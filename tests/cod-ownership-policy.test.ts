import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
type SqlValue = string | number | null;
type Database = {
  exec(sql: string): void;
  prepare(sql: string): {
    all(...values: SqlValue[]): Record<string, unknown>[];
    run(...values: SqlValue[]): { changes: number | bigint };
  };
  close(): void;
};
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as { DatabaseSync: new (name: string) => Database };
import { test } from "node:test";
import { notifyVerifiedOrderUsingDatabase } from "../src/lib/checkout/notification";
import { placeCheckoutUsingDatabase, type CheckoutDatabase } from "../src/lib/checkout/placement";
import { approveCheckoutPayment } from "../src/lib/checkout/review-actions";
import { issueOwnershipClaimCode } from "../src/lib/nfc/claim-code-issuer";
import { claimOwnershipAtomically, hashOwnershipClaimCode } from "../src/lib/nfc/claims";
import { getOperationsReport } from "../src/lib/admin/operations-reports";
import { getCodSettlementDetails, recordCodSettlement } from "../src/lib/checkout/cod-settlement";
import { getOrderCodeRecovery } from "../src/lib/nfc/order-code-recovery";

function fixture() {
  const sqlite = new DatabaseSync(":memory:");
  for (const name of readdirSync("cloudflare/migrations").filter(f => f.endsWith(".sql")).sort()) {
    sqlite.exec(readFileSync(`cloudflare/migrations/${name}`, "utf8"));
  }
  const db = ((parts: TemplateStringsArray, ...params: unknown[]) =>
    sqlite.prepare(parts.join("?")).all(...params as SqlValue[])) as CheckoutDatabase;
  db.batch = async (statements) => {
    sqlite.exec("BEGIN");
    try {
      const changes = statements.map(({ query, params }) => Number(sqlite.prepare(query).run(...params as SqlValue[]).changes));
      sqlite.exec("COMMIT");
      return changes;
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    }
  };
  sqlite.exec(`
    INSERT INTO users(id,email,email_verified_at) VALUES('buyer','buyer@example.test',datetime('now')),('reviewer','reviewer@example.test',datetime('now'));
    INSERT INTO products(id,name,slug,price,stock) VALUES('cod-fixture','Sample Jacket','sample-jacket',150000,1);
    INSERT INTO product_items(id,product_id,public_id,serial_number,status)
      VALUES('item-fixture','cod-fixture','gp-sample-fixture','GP-FIXTURE-01','available');
    INSERT INTO nfc_tags(id,product_item_id,chip_uid,provisioning_status) VALUES('tag-fixture','item-fixture','04ABCD01','qa_passed');
  `);
  return { db, sqlite };
}

for (const method of ["cod", "mmqr"] as const) {
  test(`${method} ownership requires full merchandise payment and can only be claimed once`, async () => {
    const savedPepper = process.env.AUTH_OTP_PEPPER;
    process.env.AUTH_OTP_PEPPER = "synthetic-ownership-policy-fixture-only".repeat(2);
    const { db, sqlite } = fixture();
    try {
      const orderId = crypto.randomUUID();
      const order = await placeCheckoutUsingDatabase({
        requestId: orderId, name: "Fixture Buyer", phone: "0912345", address: "123 Test Street",
        city: "yangon", township: "Test township", method, lines: [{ productId: "cod-fixture", variantId: null, quantity: 1 }],
        deliveryOption: "doorstep",
      }, { id: "buyer", email: "buyer@example.test" }, db, { deliveryOptions: [{ id: "doorstep", label: "Doorstep", fee: 0 }] });
      assert.ok(order);
      assert.equal(order.amount, method === "cod" ? 10_000 : 150_000);
      assert.equal(order.balance_due, method === "cod" ? 140_000 : 0);
      assert.deepEqual(await getOrderCodeRecovery(db, orderId), []);
      await assert.rejects(issueOwnershipClaimCode(db, "item-fixture", orderId, "reviewer"), /approved order/);

      const [inserted] = await db.batch([{ query:
        "INSERT INTO checkout_payment_proofs(order_id,object_key,content_type,byte_length) VALUES(?,'fixture/never-read','image/png',8)",
        params: [orderId],
      }]);
      assert.equal(inserted, 1);
      const expected = { id: orderId, status: "pending", payment_status: "pending",
        amount: Number(order.amount), payment_note: String(order.payment_note) };
      const review = { amount: Number(order.amount), note: String(order.payment_note), transaction: "BANK-FIXTURE-001",
        deliveryFee: 3000, courier: "", tracking: "", proofRevision: 1 };
      assert.equal(await approveCheckoutPayment(db, expected, "reviewer", review), "approved");
      assert.notEqual(await approveCheckoutPayment(db, expected, "reviewer", review), "approved");
      const [record] = await db`
        SELECT o.status, o.payment_status, c.balance_due, c.delivery_fee, c.verified_transaction
        FROM orders o JOIN checkout_orders c ON c.order_id = o.id WHERE o.id=${orderId}
      `;
      assert.equal(record.status, "paid");
      assert.equal(record.payment_status, "approved");
      assert.equal(record.balance_due, method === "cod" ? 140_000 : 0);
      assert.equal(record.delivery_fee, 3000);

      let written = "";
      const deps = {
        database: db,
        issueClaimCode: (piece: string, order: string, actor: string) => issueOwnershipClaimCode(db, piece, order, actor),
        sendEmail: async ({ textContent }: { textContent: string }) => { written = textContent; },
      };
      assert.equal(await notifyVerifiedOrderUsingDatabase(orderId, "reviewer", deps), "sent");
      assert.equal(await notifyVerifiedOrderUsingDatabase(orderId, "reviewer", deps), "unchanged");
      if (method === "cod") {
        assert.match(written, /COD deposit verified/);
        assert.match(written, /Remaining merchandise balance payable on arrival: 140,000 MMK/);
        assert.doesNotMatch(written, /Ownership claim code:/);
        assert.deepEqual(await getOrderCodeRecovery(db, orderId), []);
        await assert.rejects(issueOwnershipClaimCode(db, "item-fixture", orderId, "reviewer"), /approved order/);

        const oldHash = await hashOwnershipClaimCode("PREVIOUSLY-SENT-TEST-CODE");
        sqlite.prepare(`INSERT INTO ownership_claim_codes(id,product_item_id,code_hash,status,expires_at)
          VALUES('old-code','item-fixture',?,'active',datetime('now','+1 day'))`).run(oldHash);
        assert.equal(await claimOwnershipAtomically(db, { publicId: "gp-sample-fixture", userId: "buyer",
          codeHash: oldHash, ownershipId: crypto.randomUUID() }), false);

        const collection = { orderId, merchandise: 140_000, shipping: 0, reference: "CASH-FIXTURE", actor: "reviewer" };
        assert.equal(await recordCodSettlement(db, collection), false, "before shipment");
        sqlite.prepare("UPDATE orders SET status='shipped' WHERE id=?").run(orderId);
        assert.equal(await recordCodSettlement(db, { ...collection, merchandise: 139_999 }), false);
        assert.equal(await recordCodSettlement(db, { ...collection, shipping: 3001 }), false);
        assert.deepEqual((await Promise.all([recordCodSettlement(db, collection), recordCodSettlement(db, collection)])).sort(), [false, true]);
        assert.deepEqual(await getCodSettlementDetails(db, orderId).then(row => [row?.balanceDue, row?.shippingDue]), [0, 3000]);
      } else {
        assert.match(written, /Ownership claim code:/);
      }
      assert.equal((await getOrderCodeRecovery(db, orderId))[0]?.state, "active");
      // A past code still expires normally, independently of collection.
      sqlite.exec("UPDATE ownership_claim_codes SET expires_at=datetime('now','-1 day')");
      assert.equal((await getOrderCodeRecovery(db, orderId))[0]?.state, "expired");
      const replacement = await issueOwnershipClaimCode(db, "item-fixture", orderId, "reviewer");
      const codeHash = await hashOwnershipClaimCode(replacement.code);
      const claim = () => claimOwnershipAtomically(db, {
        publicId: "gp-sample-fixture", userId: "buyer", codeHash, ownershipId: crypto.randomUUID(),
      });
      assert.equal(await claim(), true);
      assert.equal(await claim(), false);
      assert.deepEqual(await getOrderCodeRecovery(db, orderId), []);
      const [cash] = await db`SELECT SUM(amount) AS total FROM payments WHERE order_id=${orderId} AND status='approved'`;
      assert.equal(cash.total, method === "cod" ? 10_000 : 150_000);
      const range = { from: "2000-01-01", to: "2100-01-01" };
      const bank = await getOperationsReport(db, "receipts", range);
      const collected = await getOperationsReport(db, "cod_cash", range);
      assert.equal(bank.rows[0][4], method === "cod" ? 10_000 : 150_000);
      assert.deepEqual(collected.rows.map(row => row.slice(2)), method === "cod" ? [[140_000, 0]] : []);
    } finally {
      sqlite.close();
      if (savedPepper === undefined) delete process.env.AUTH_OTP_PEPPER;
      else process.env.AUTH_OTP_PEPPER = savedPepper;
    }
  });
}
