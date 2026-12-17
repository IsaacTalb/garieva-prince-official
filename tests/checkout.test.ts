import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import {
  CheckoutError,
  checkoutInput as checkoutInputSchema,
  getCheckoutPaymentUsingDatabase,
  placeCheckoutUsingDatabase,
  type CheckoutDatabase,
} from "../src/lib/checkout/placement";
import {
  approveCheckoutPayment,
  cancelCheckoutOrder,
} from "../src/lib/checkout/review-actions";
import { notifyVerifiedOrderUsingDatabase } from "../src/lib/checkout/notification";
import { getCheckoutProof, getOwnedCheckoutProofOrder, requestProofReplacement, saveOwnedCheckoutProof } from "../src/lib/checkout/payment-proof";
import { matchesProofImage } from "../src/lib/checkout/proof-image";
import { fetchMerchantQr } from "../src/lib/checkout/qr-image";
import { getOrderCodeRecovery } from "../src/lib/nfc/order-code-recovery";
import { issueOwnershipClaimCode } from "../src/lib/nfc/claim-code-issuer";
import {
  claimOwnershipAtomically,
  hashOwnershipClaimCode,
} from "../src/lib/nfc/claims";

type SQLiteValue = string | number | null | Uint8Array;
type SQLiteStatement = {
  bind(values: SQLiteValue[]): void;
  step(): boolean;
  getAsObject(): Record<string, SQLiteValue>;
  free(): void;
};
type SQLiteDatabase = {
  exec(query: string): Array<{ columns: string[]; values: SQLiteValue[][] }>;
  prepare(query: string): SQLiteStatement;
  getRowsModified(): number;
  close(): void;
};
type SqlJsInitializer = () => Promise<{ Database: new () => SQLiteDatabase }>;
type SqlJsModule = SqlJsInitializer | { default?: SqlJsInitializer };

const sqlModule = createRequire(import.meta.url)(
  "sql.js/dist/sql-wasm-inline.js",
) as SqlJsModule;

async function initializeDatabase() {
  if (typeof sqlModule === "function") return sqlModule();
  if (typeof sqlModule.default === "function") return sqlModule.default();
  throw new TypeError("The SQL.js inline-WASM initializer is unavailable.");
}

async function createDatabase() {
  const SQL = await initializeDatabase();
  const sqlite = new SQL.Database();
  const migrationDirectory = path.resolve("cloudflare", "migrations");
  const migrations = (await readdir(migrationDirectory))
    .filter((name) => /^\d+.*\.sql$/.test(name))
    .sort();
  for (const migration of migrations) {
    sqlite.exec(await readFile(path.join(migrationDirectory, migration), "utf8"));
  }

  const execute = (query: string, params: SQLiteValue[] = []) => {
    const statement = sqlite.prepare(query);
    try {
      statement.bind(params);
      statement.step();
      return sqlite.getRowsModified();
    } finally {
      statement.free();
    }
  };
  let batchTail = Promise.resolve();
  const database = ((strings: TemplateStringsArray, ...values: unknown[]) => {
    const query = strings.reduce(
      (text, part, index) => text + (index ? "?" : "") + part,
      "",
    );
    const statement = sqlite.prepare(query);
    try {
      statement.bind(values as SQLiteValue[]);
      const rows: Record<string, SQLiteValue>[] = [];
      while (statement.step()) rows.push(statement.getAsObject());
      return rows;
    } finally {
      statement.free();
    }
  }) as CheckoutDatabase;
  database.batch = async (statements) => {
    const previous = batchTail;
    let release!: () => void;
    batchTail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    sqlite.exec("BEGIN TRANSACTION");
    try {
      const changes = statements.map(({ query, params }) =>
        execute(query, params as SQLiteValue[]),
      );
      sqlite.exec("COMMIT");
      return changes;
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    } finally {
      release();
    }
  };

  execute("INSERT INTO users (id,email) VALUES (?,?)", ["customer-1", "one@example.test"]);
  execute("INSERT INTO users (id,email) VALUES (?,?)", ["customer-2", "two@example.test"]);
  execute(
    "INSERT INTO products (id,name,slug,price,stock) VALUES (?,?,?,?,?)",
    ["product-75k", "75K Coat", "75k-coat", 75_000, 8],
  );
  execute(
    "INSERT INTO products (id,name,slug,price,stock) VALUES (?,?,?,?,?)",
    ["product-variant", "195K Coat", "195k-coat", 250_000, 8],
  );
  execute(
    "INSERT INTO product_variants (id,product_id,size,stock,price) VALUES (?,?,?,?,?)",
    ["variant-195k", "product-variant", "L", 1, 195_000],
  );
  execute(
    "INSERT INTO products (id,name,slug,price,stock) VALUES (?,?,?,?,?)",
    ["product-4175k", "4.175M Coat", "4175k-coat", 4_175_000, 2],
  );
  execute(
    "INSERT INTO products (id,name,slug,price,stock) VALUES (?,?,?,?,?)",
    ["product-single", "Single Stock", "single-stock", 75_000, 1],
  );
  execute(
    "INSERT INTO products (id,name,slug,price,stock) VALUES (?,?,?,?,?)",
    ["product-nfc", "NFC Garment", "nfc-garment", 75_000, 3],
  );
  execute(
    "INSERT INTO product_items (id,product_id,variant_id,public_id,serial_number,status) VALUES (?,?,?,?,?,?)",
    ["item-nfc-1", "product-nfc", null, "GP-AUDIT-1", "SERIAL-1", "available"],
  );
  execute(
    "INSERT INTO nfc_tags (id,product_item_id,chip_uid,provisioning_status) VALUES (?,?,?,?)",
    ["tag-nfc-1", "item-nfc-1", "04AABBCC", "qa_passed"],
  );

  return { database, execute, sqlite };
}

function checkoutInput(
  requestId: string,
  productId: string,
  method: "mmqr" | "cod",
  variantId: string | null = null,
) {
  return {
    requestId,
    name: "Synthetic Customer",
    phone: "09123456789",
    address: "12 Test Street",
    city: "yangon" as const,
    township: "Kamayut",
    deliveryOption: "doorstep",
    method,
    lines: [{ productId, variantId, quantity: 1 }],
  };
}

const deliveryConfig = {
  deliveryOptions: [{ id: "doorstep", label: "Doorstep delivery", fee: 4_000 }],
};

test("full MMQR payments use database prices and exclude delivery from the payable amount", async () => {
  const { database, sqlite } = await createDatabase();
  try {
    const order75k = await placeCheckoutUsingDatabase(
      checkoutInput(crypto.randomUUID(), "product-75k", "mmqr"),
      { id: "customer-1", email: "one@example.test" },
      database,
      deliveryConfig,
    );
    const order4175k = await placeCheckoutUsingDatabase(
      checkoutInput(crypto.randomUUID(), "product-4175k", "mmqr"),
      { id: "customer-1", email: "one@example.test" },
      database,
      deliveryConfig,
    );

    assert.equal(Number(order75k?.total_amount), 75_000);
    assert.equal(Number(order75k?.amount), 75_000);
    assert.match(String(order75k?.order_number), /^75K-\d{6}$/);
    assert.equal(Number(order4175k?.total_amount), 4_175_000);
    assert.equal(Number(order4175k?.amount), 4_175_000);
    assert.match(String(order4175k?.order_number), /^4\.175M-\d{6}$/);
    assert.equal(
      sqlite.exec("SELECT delivery_fee FROM checkout_orders WHERE order_id = '" + String(order75k?.id) + "'")[0].values[0][0],
      4_000,
    );
  } finally {
    sqlite.close();
  }
});

test("the configured merchant QR proxy returns a bounded downloadable image", async () => {
  const image = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAwUBAScY42YAAAAASUVORK5CYII=", "base64"));
  let requested = false;
  const response = await fetchMerchantQr(
    new URL("https://merchant.example.test/qr.png"),
    async (input, init) => {
      requested = String(input) === "https://merchant.example.test/qr.png"
        && init?.redirect === "error";
      return new Response(image, { headers: { "content-type": "image/png" } });
    },
  );

  assert.equal(requested, true);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/png");
  assert.match(response.headers.get("content-disposition") ?? "", /garieva-prince-mmqr\.png/);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), image);
});

test("COD records exactly a 10,000 MMK deposit and the remaining merchandise balance", async () => {
  const { database, sqlite } = await createDatabase();
  try {
    const order = await placeCheckoutUsingDatabase(
      checkoutInput(crypto.randomUUID(), "product-variant", "cod", "variant-195k"),
      { id: "customer-1", email: "one@example.test" },
      database,
      deliveryConfig,
    );
    const [details] = await database`
      SELECT payment_note, balance_due, delivery_fee
      FROM checkout_orders WHERE order_id=${String(order?.id)}
    `;

    assert.equal(Number(order?.total_amount), 195_000);
    assert.equal(Number(order?.amount), 10_000);
    assert.match(String(details.payment_note), /^10K-\d{6}$/);
    assert.equal(order?.payment_note, details.payment_note);
    assert.equal(Number(details.balance_due), 185_000);
    assert.equal(Number(details.delivery_fee), 4_000);
    assert.match(String(order?.order_number), /^195K-\d{6}$/);
  } finally {
    sqlite.close();
  }
});

test("archived variants are unavailable to checkout and cannot be reserved by a stale request", async () => {
  const { database, execute, sqlite } = await createDatabase();
  try {
    execute("UPDATE product_variants SET is_active=0 WHERE id=?", ["variant-195k"]);
    await assert.rejects(
      placeCheckoutUsingDatabase(
        checkoutInput(crypto.randomUUID(), "product-variant", "mmqr", "variant-195k"),
        { id: "customer-1", email: "one@example.test" },
        database,
        deliveryConfig,
      ),
      CheckoutError,
    );

    execute("INSERT INTO orders (id,order_number,user_id,customer_name,customer_email,customer_phone,total_amount) VALUES (?,?,?,?,?,?,?)",
      ["stale-order", "STALE-ORDER", "customer-1", "Synthetic", "one@example.test", "09123456789", 195_000]);
    execute("INSERT INTO checkout_orders (order_id,delivery_address,delivery_option,delivery_fee,payment_reference,payment_note,balance_due) VALUES (?,?,?,?,?,?,?)",
      ["stale-order", "1 Test Street", "doorstep", 0, "STALE-REF", "STALE-REF", 0]);
    assert.throws(() => execute(
      "INSERT INTO order_items (id,order_id,product_id,variant_id,quantity,unit_price) VALUES (?,?,?,?,?,?)",
      ["stale-item", "stale-order", "product-variant", "variant-195k", 1, 195_000],
    ), /checkout_stock_or_price_changed/);
    assert.equal(sqlite.exec("SELECT stock FROM product_variants WHERE id='variant-195k'")[0].values[0][0], 1);
    assert.equal(sqlite.exec("SELECT COUNT(*) FROM order_items WHERE id='stale-item'")[0].values[0][0], 0);
  } finally {
    sqlite.close();
  }
});

test("duplicate requests are idempotent and concurrent buyers cannot oversell products or variants", async () => {
  const { database, sqlite } = await createDatabase();
  try {
    const duplicateId = crypto.randomUUID();
    const sameRequest = checkoutInput(duplicateId, "product-75k", "mmqr");
    const duplicateResults = await Promise.all([
      placeCheckoutUsingDatabase(sameRequest, { id: "customer-1", email: "one@example.test" }, database, deliveryConfig),
      placeCheckoutUsingDatabase(sameRequest, { id: "customer-1", email: "one@example.test" }, database, deliveryConfig),
    ]);
    assert.equal(duplicateResults[0]?.id, duplicateResults[1]?.id);
    assert.equal(sqlite.exec("SELECT COUNT(*) FROM orders")[0].values[0][0], 1);
    assert.equal(sqlite.exec("SELECT stock FROM products WHERE id='product-75k'")[0].values[0][0], 7);

    const competingOrders = await Promise.allSettled([
      placeCheckoutUsingDatabase(checkoutInput(crypto.randomUUID(), "product-single", "mmqr"), { id: "customer-1", email: "one@example.test" }, database, deliveryConfig),
      placeCheckoutUsingDatabase(checkoutInput(crypto.randomUUID(), "product-single", "mmqr"), { id: "customer-2", email: "two@example.test" }, database, deliveryConfig),
    ]);
    assert.equal(competingOrders.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(competingOrders.filter((result) => result.status === "rejected").length, 1);
    assert.equal(sqlite.exec("SELECT COUNT(*) FROM orders WHERE order_number LIKE '75K-%'")[0].values[0][0], 2);
    assert.equal(sqlite.exec("SELECT stock FROM products WHERE id='product-single'")[0].values[0][0], 0);

    const competingVariantOrders = await Promise.allSettled([
      placeCheckoutUsingDatabase(checkoutInput(crypto.randomUUID(), "product-variant", "mmqr", "variant-195k"), { id: "customer-1", email: "one@example.test" }, database, deliveryConfig),
      placeCheckoutUsingDatabase(checkoutInput(crypto.randomUUID(), "product-variant", "mmqr", "variant-195k"), { id: "customer-2", email: "two@example.test" }, database, deliveryConfig),
    ]);
    assert.equal(competingVariantOrders.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(competingVariantOrders.filter((result) => result.status === "rejected").length, 1);
    assert.equal(sqlite.exec("SELECT stock FROM product_variants WHERE id='variant-195k'")[0].values[0][0], 0);
  } finally {
    sqlite.close();
  }
});

test("admin approval requires the expected amount and note and rejects reused transaction IDs", async () => {
  const { database, sqlite } = await createDatabase();
  try {
    const first = await placeCheckoutUsingDatabase(
      checkoutInput(crypto.randomUUID(), "product-75k", "mmqr"),
      { id: "customer-1", email: "one@example.test" },
      database,
      deliveryConfig,
    );
    const second = await placeCheckoutUsingDatabase(
      checkoutInput(crypto.randomUUID(), "product-75k", "mmqr"),
      { id: "customer-2", email: "two@example.test" },
      database,
      deliveryConfig,
    );
    const proofFor = async (id: string) => database`
      INSERT INTO checkout_payment_proofs (order_id, object_key, content_type, byte_length)
      VALUES (${id}, ${`checkout-proofs/${id}/sample.png`}, 'image/png', 100)
    `;
    const readPending = async (orderId: string) => {
      const [row] = await database`
        SELECT o.id, o.status, p.status AS payment_status, p.amount, checkout.payment_note
        FROM orders o JOIN payments p ON p.order_id=o.id
        JOIN checkout_orders checkout ON checkout.order_id=o.id WHERE o.id=${orderId}
      `;
      return {
        id: String(row.id),
        status: String(row.status),
        payment_status: String(row.payment_status),
        amount: Number(row.amount),
        payment_note: String(row.payment_note),
      };
    };
    const approval = {
      amount: 75_000,
      note: String(first?.order_number),
      transaction: "BANK-TXN-001",
      proofRevision: 1,
      deliveryFee: 4_000,
      courier: "Synthetic Courier",
      tracking: "TRACK-001",
    };

    assert.equal(
      await approveCheckoutPayment(database, await readPending(String(first?.id)), "admin-test", { ...approval, amount: 1 }),
      "mismatch",
    );
    assert.equal(
      await approveCheckoutPayment(database, await readPending(String(first?.id)), "admin-test", { ...approval, note: "wrong-note" }),
      "mismatch",
    );
    assert.equal(
      await approveCheckoutPayment(database, await readPending(String(first?.id)), "admin-test", approval),
      "proof-required",
    );
    await proofFor(String(first?.id));
    await proofFor(String(second?.id));
    assert.equal(
      await approveCheckoutPayment(database, await readPending(String(first?.id)), "admin-test", approval),
      "approved",
    );
    assert.equal(
      await approveCheckoutPayment(database, await readPending(String(second?.id)), "admin-test", {
        ...approval,
        note: String(second?.order_number),
        transaction: "BANK-TXN-001",
      }),
      "duplicate-transaction",
    );
    assert.equal(sqlite.exec("SELECT payment_status FROM orders WHERE id='" + String(first?.id) + "'")[0].values[0][0], "approved");
    assert.equal(sqlite.exec("SELECT payment_status FROM orders WHERE id='" + String(second?.id) + "'")[0].values[0][0], "pending");
  } finally {
    sqlite.close();
  }
});

test("cancelling an unpaid order releases reserved stock exactly once", async () => {
  const { database, sqlite } = await createDatabase();
  try {
    const order = await placeCheckoutUsingDatabase(
      checkoutInput(crypto.randomUUID(), "product-nfc", "cod"),
      { id: "customer-1", email: "one@example.test" },
      database,
      deliveryConfig,
    );
    assert.equal(sqlite.exec("SELECT stock FROM products WHERE id='product-nfc'")[0].values[0][0], 2);
    assert.equal(sqlite.exec("SELECT status FROM product_items WHERE id='item-nfc-1'")[0].values[0][0], "reserved");
    assert.equal(await cancelCheckoutOrder(database, String(order?.id), "admin-test", "Customer cancelled"), true);
    assert.equal(await cancelCheckoutOrder(database, String(order?.id), "admin-test", "Repeated cancel"), false);
    assert.equal(sqlite.exec("SELECT stock FROM products WHERE id='product-nfc'")[0].values[0][0], 3);
    assert.equal(sqlite.exec("SELECT status FROM product_items WHERE id='item-nfc-1'")[0].values[0][0], "available");
  } finally {
    sqlite.close();
  }
});

test("failed confirmation retries preserve approval, send required details, and replace expired claim codes", async () => {
  const priorPepper = process.env.AUTH_OTP_PEPPER;
  process.env.AUTH_OTP_PEPPER = "checkout-regression-test-pepper-32-chars";
  const { database, sqlite } = await createDatabase();
  try {
    const order = await placeCheckoutUsingDatabase(
      checkoutInput(crypto.randomUUID(), "product-nfc", "cod"),
      { id: "customer-1", email: "one@example.test" },
      database,
      deliveryConfig,
    );
    // Pretend this order was placed before the new migration: its note and
    // the ability to reconcile it without screenshot must remain unchanged.
    await database`UPDATE checkout_orders SET delivery_city=NULL, payment_note='Deposit' WHERE order_id=${String(order?.id)}`;
    const [pending] = await database`
      SELECT o.id, o.status, p.status AS payment_status, p.amount, checkout.payment_note
      FROM orders o JOIN payments p ON p.order_id=o.id
      JOIN checkout_orders checkout ON checkout.order_id=o.id WHERE o.id=${String(order?.id)}
    `;
    assert.equal(
      await approveCheckoutPayment(database, {
        id: String(pending.id),
        status: String(pending.status),
        payment_status: String(pending.payment_status),
        amount: Number(pending.amount),
        payment_note: String(pending.payment_note),
      }, "admin-test", {
        amount: 10_000,
        note: "Deposit",
        transaction: "BANK-COD-001",
        deliveryFee: 4_000,
        courier: "Test Courier",
        tracking: "TRACK-COD-001",
      }),
      "approved",
    );

    // Exercise the existing mail retry after the owner has recorded the full COD balance.
    await database`INSERT OR IGNORE INTO users (id,email) VALUES ('admin-test','reviewer@example.test')`;
    await database`UPDATE orders SET status='shipped' WHERE id=${String(order?.id)}`;
    await database`INSERT INTO checkout_cod_settlements
      (order_id,receipt_reference,merchandise_amount,shipping_amount,recorded_by)
      VALUES (${String(order?.id)},'TEST-RECEIPT',65000,0,'admin-test')`;

    let shouldFail = true;
    const emails: Array<{ textContent: string }> = [];
    const dependencies = {
      database,
      issueClaimCode: (productItemId: string, orderId: string, actorId: string) =>
        issueOwnershipClaimCode(database, productItemId, orderId, actorId),
      sendEmail: async (email: { textContent: string }) => {
        emails.push(email);
        if (shouldFail) throw new Error("Mock email transport failure");
      },
    };
    assert.equal(await notifyVerifiedOrderUsingDatabase(String(order?.id), "admin-test", dependencies), "failed");
    assert.equal(sqlite.exec("SELECT payment_status FROM orders WHERE id='" + String(order?.id) + "'")[0].values[0][0], "approved");
    assert.equal(sqlite.exec("SELECT email_state FROM checkout_orders WHERE order_id='" + String(order?.id) + "'")[0].values[0][0], "failed");
    assert.equal(sqlite.exec("SELECT COUNT(*) FROM ownership_claim_codes WHERE status='active'")[0].values[0][0], 0);

    shouldFail = false;
    const retryResults = await Promise.all([
      notifyVerifiedOrderUsingDatabase(String(order?.id), "admin-test", dependencies),
      notifyVerifiedOrderUsingDatabase(String(order?.id), "admin-test", dependencies),
    ]);
    assert.deepEqual(retryResults.sort(), ["sent", "unchanged"]);
    assert.equal(await notifyVerifiedOrderUsingDatabase(String(order?.id), "admin-test", dependencies), "unchanged");
    assert.equal(sqlite.exec("SELECT COUNT(*) FROM ownership_claim_codes WHERE status='active'")[0].values[0][0], 1);
    assert.match(emails[1].textContent, /NFC Garment/);
    assert.match(emails[1].textContent, /4,000 MMK/);
    assert.match(emails[1].textContent, /Remaining merchandise balance payable on arrival: 0 MMK/);
    assert.match(emails[1].textContent, /TRACK-COD-001/);
    const code = emails[1].textContent.match(/Ownership claim code: ([A-F0-9]{40})/)?.[1];
    assert.ok(code);

    const [claim] = await database`
      SELECT id, code_hash FROM ownership_claim_codes WHERE product_item_id='item-nfc-1' AND status='active'
    `;
    await database`
      UPDATE ownership_claim_codes SET expires_at='2000-01-01T00:00:00.000Z' WHERE id=${String(claim.id)}
    `;
    assert.equal(
      await claimOwnershipAtomically({ batch: database.batch }, {
        publicId: "GP-AUDIT-1",
        userId: "customer-1",
        codeHash: await hashOwnershipClaimCode(code),
        ownershipId: crypto.randomUUID(),
      }),
      false,
    );
    const replacement = await issueOwnershipClaimCode(database, "item-nfc-1", String(order?.id), "admin-test");
    assert.notEqual(replacement.code, code);
    assert.equal(sqlite.exec("SELECT status FROM ownership_claim_codes WHERE id='" + String(claim.id) + "'")[0].values[0][0], "expired");
    assert.equal(sqlite.exec("SELECT COUNT(*) FROM ownership_claim_codes WHERE status='active'")[0].values[0][0], 1);
  } finally {
    if (priorPepper === undefined) delete process.env.AUTH_OTP_PEPPER;
    else process.env.AUTH_OTP_PEPPER = priorPepper;
    sqlite.close();
  }
});

test("server rejects COD outside Yangon and Mandalay and persists delivery details for other-city MMQR", async () => {
  const { database, sqlite } = await createDatabase();
  try {
    const input = {
      ...checkoutInput(crypto.randomUUID(), "product-75k", "cod"),
      city: "other" as const, township: "Aungmyethazan", locality: "Naypyitaw",
    };
    assert.equal(checkoutInputSchema.safeParse({ ...input, city: undefined }).success, false);
    assert.equal(checkoutInputSchema.safeParse({ ...input, locality: undefined }).success, false);
    const customer = { id: "customer-1", email: "one@example.test" };
    await assert.rejects(placeCheckoutUsingDatabase(input, customer, database, deliveryConfig), /only available in Yangon and Mandalay/);
    const full = await placeCheckoutUsingDatabase({ ...input, method: "mmqr" }, customer, database, deliveryConfig);
    assert.equal(full?.amount, 75_000);
    const [details] = await database`SELECT delivery_address, delivery_city FROM checkout_orders WHERE order_id=${input.requestId}`;
    assert.equal(details.delivery_address, "12 Test Street, Aungmyethazan, Naypyitaw");
    assert.equal(details.delivery_city, "other");
    const cod = await placeCheckoutUsingDatabase({
      ...input, requestId: crypto.randomUUID(), city: "mandalay", locality: undefined,
    }, customer, database, deliveryConfig);
    assert.equal(cod?.amount, 10_000);
    assert.match(String(cod?.payment_note), /^10K-\d{6}$/);
    assert.match(String(cod?.order_number), /^75K-\d{6}$/);
  } finally {
    sqlite.close();
  }
});

test("proof storage binds to the buyer’s pending order and keeps a single durable receipt across retries", async () => {
  const { database, sqlite } = await createDatabase();
  try {
    const orderId = crypto.randomUUID();
    await placeCheckoutUsingDatabase(checkoutInput(orderId, "product-75k", "mmqr"),
      { id: "customer-1", email: "one@example.test" }, database, deliveryConfig);
    assert.equal(await getOwnedCheckoutProofOrder(database, orderId, "customer-2"), null);
    const bytes = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
    assert.equal(matchesProofImage(bytes, "image/png"), true);
    assert.equal(matchesProofImage(bytes, "image/jpeg"), false);
    assert.equal(matchesProofImage(new TextEncoder().encode("<svg></svg>"), "image/png"), false);
    const images = new Map<string, Uint8Array>();
    const storage = {
      async put(key: string, _mime: string, data: Uint8Array) { images.set(key, data); },
      async remove(key: string) { images.delete(key); },
    };
    const record = { db: database, storage, orderId, userId: "customer-1", contentType: "image/png" as const, bytes };
    assert.equal(await saveOwnedCheckoutProof({ ...record, userId: "customer-2" }), null);
    assert.equal(images.size, 0);
    const [first, duplicate] = await Promise.all([saveOwnedCheckoutProof(record), saveOwnedCheckoutProof(record)]);
    assert.ok(first);
    assert.equal(first, duplicate);
    const proof = await getCheckoutProof(database, orderId);
    assert.equal(images.size, 1);
    assert.ok(images.has(String(proof?.object_key)));
    const payment = await getCheckoutPaymentUsingDatabase(orderId, "customer-1", database);
    assert.equal(payment?.proof_submitted_at, first);
    assert.equal(payment?.payment_status, "pending");
    assert.equal(await getCheckoutPaymentUsingDatabase(orderId, "customer-2", database), null);
    await cancelCheckoutOrder(database, orderId, "admin-test", "Unpaid cancellation");
    assert.equal((await getOwnedCheckoutProofOrder(database, orderId, "customer-1"))?.status, "cancelled");
  } finally {
    sqlite.close();
  }
});


test("order recovery lists only eligible unclaimed paid allocations without exposing code records", async () => {
  const { database, execute, sqlite } = await createDatabase();
  try {
    const order = await placeCheckoutUsingDatabase(
      checkoutInput(crypto.randomUUID(), "product-nfc", "mmqr"),
      { id: "customer-1", email: "one@example.test" }, database, deliveryConfig,
    );
    const id = String(order?.id);
    assert.deepEqual(await getOrderCodeRecovery(database, id), []);
    execute("UPDATE orders SET status='paid',payment_status='approved' WHERE id=?", [id]);
    execute("UPDATE payments SET status='approved' WHERE order_id=?", [id]);
    execute("UPDATE product_items SET status='sold' WHERE id='item-nfc-1'");
    const eligible = { id: "item-nfc-1", serial: "SERIAL-1", productName: "NFC Garment" };
    assert.deepEqual(await getOrderCodeRecovery(database, id), [{ ...eligible, state: "not_issued" }]);
    execute("INSERT INTO ownership_claim_codes (id,product_item_id,code_hash,status,expires_at) VALUES ('claim','item-nfc-1','never-return-this','active',datetime('now','-1 day'))");
    assert.deepEqual(await getOrderCodeRecovery(database, id), [{ ...eligible, state: "expired" }]);
    execute("UPDATE ownership_claim_codes SET expires_at=datetime('now','+1 day') WHERE id='claim'");
    assert.deepEqual(await getOrderCodeRecovery(database, id), [{ ...eligible, state: "active" }]);
    execute("INSERT INTO ownerships (id,product_item_id,user_id,acquisition_type) VALUES ('owned','item-nfc-1','customer-1','original_purchase')");
    assert.deepEqual(await getOrderCodeRecovery(database, id), []);
  } finally {
    sqlite.close();
  }
});

test("a requested replacement retains the original privately and blocks stale approvals", async () => {
  const { database, sqlite } = await createDatabase();
  try {
    const orderId = crypto.randomUUID();
    const order = await placeCheckoutUsingDatabase(checkoutInput(orderId, "product-75k", "cod"),
      { id: "customer-1", email: "one@example.test" }, database, deliveryConfig);
    const orderToApprove = { id: orderId, status: "pending", payment_status: "pending", amount: 10_000, payment_note: String(order?.payment_note) };
    const approval = { amount: 10_000, note: String(order?.payment_note), transaction: "SYNTHETIC-042", deliveryFee: 500,
      courier: "", tracking: "", proofRevision: 1 };
    const images = new Map<string, Uint8Array>();
    const storage = {
      async put(key: string, _mime: string, data: Uint8Array) { images.set(key, data); },
      async remove(key: string) { images.delete(key); },
    };
    const upload = { db: database, storage, orderId, userId: "customer-1", contentType: "image/jpeg" as const,
      bytes: Uint8Array.from([255, 216, 255, 0, 1]) };
    await saveOwnedCheckoutProof(upload);
    const original = await getCheckoutProof(database, orderId);
    assert.equal(original?.revision, 1);
    assert.equal(await requestProofReplacement(database, orderId, 2, "unreadable"), false);
    assert.equal(await requestProofReplacement(database, orderId, 1, "wrong_receipt"), true);
    assert.equal(await requestProofReplacement(database, orderId, 1, "missing_details"), false);
    assert.equal((await getCheckoutPaymentUsingDatabase(orderId, "customer-1", database))?.replacement_reason, "wrong_receipt");
    assert.equal(await getCheckoutPaymentUsingDatabase(orderId, "customer-2", database), null);
    assert.equal(await approveCheckoutPayment(database, orderToApprove, "admin-test", approval), "proof-changed");
    assert.equal(await saveOwnedCheckoutProof({ ...upload, userId: "customer-2", revision: 1 }), null);
    assert.equal(await saveOwnedCheckoutProof({ ...upload, revision: 2 }), null);
    assert.equal(images.size, 1);
    const replacement = { ...upload, bytes: Uint8Array.from([255, 216, 255, 0, 2]), revision: 1 };
    const [date1, date2] = await Promise.all([saveOwnedCheckoutProof(replacement), saveOwnedCheckoutProof(replacement)]);
    assert.ok(date1);
    assert.equal(date1, date2);
    const current = await getCheckoutProof(database, orderId);
    assert.equal(current?.revision, 2);
    assert.equal(current?.replacement_requested_at, null);
    assert.notEqual(current?.object_key, original?.object_key);
    assert.equal(images.size, 2);
    const publicPayment = await getCheckoutPaymentUsingDatabase(orderId, "customer-1", database);
    assert.equal(publicPayment?.payment_status, "pending");
    assert.equal(publicPayment?.replacement_reason, null);
    assert.ok(!Object.hasOwn(publicPayment!, "object_key"));
    const [history] = await database`SELECT object_key, replacement_reason FROM checkout_payment_proof_history WHERE order_id=${orderId} AND revision=1`;
    assert.equal(history.object_key, original?.object_key);
    assert.equal(history.replacement_reason, "wrong_receipt");
    assert.equal(await approveCheckoutPayment(database, orderToApprove, "admin-test", approval), "proof-changed");
    assert.equal(await approveCheckoutPayment(database, orderToApprove, "admin-test", { ...approval, proofRevision: 2 }), "approved");
    assert.equal(await requestProofReplacement(database, orderId, 2, "unreadable"), false);
  } finally {
    sqlite.close();
  }
});

test("QR preflight fails closed on bad status, type, bytes, truncated and oversized responses", async () => {
  const url = new URL("https://merchant.example.test/qr");
  const png = { "content-type": "image/png" };
  for (const response of [
    new Response(null, { status: 503 }),
    new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } }),
    new Response("<html>Sign-in required</html>", { headers: png }),
    new Response(new Uint8Array([255, 216, 255]), { headers: { "content-type": "image/jpeg" } }),
    new Response(new Uint8Array(2_000_001), { headers: png }),
    new Response(null, { headers: png }),
  ]) {
    assert.equal((await fetchMerchantQr(url, async () => response)).status, 502);
  }
  assert.equal((await fetchMerchantQr(url, async () => { throw new Error("offline"); })).status, 502);
});

test("150K full MMQR, Yangon 10K deposit and Mandalay 10K deposit use the exact payer note and saved delivery fee", async () => {
  const { database, sqlite } = await createDatabase();
  const buyer = { id: "customer-1", email: "one@example.test" };
  try {
    for (const [method, city, quantity, amount, remaining] of [
      ["mmqr", "other", 2, 150_000, 0],
      ["cod", "yangon", 2, 10_000, 140_000],
      ["cod", "mandalay", 1, 10_000, 65_000],
    ] as const) {
      const input = { ...checkoutInput(crypto.randomUUID(), "product-75k", method), city, locality: "Test city" };
      input.lines[0].quantity = quantity;
      const order = await placeCheckoutUsingDatabase(input, buyer, database, {
        deliveryOptions: [{ id: "doorstep", label: "Doorstep delivery", fee: 0 }],
      });
      assert.equal(order?.amount, amount);
      assert.equal(order?.balance_due, remaining);
      assert.equal(order?.delivery_fee, 0);
      assert.equal(order?.payment_status, "pending");
      assert.equal(order?.status, "pending");
      assert.match(String(order?.payment_note), method === "mmqr" ? /^150K-\d{6}$/ : /^10K-\d{6}$/);
      assert.equal(order?.id, input.requestId);
      assert.equal((await getCheckoutPaymentUsingDatabase(input.requestId, buyer.id, database))?.payment_note, order?.payment_note);
    }
  } finally { sqlite.close(); }
});

test("COD below 10K is rejected; exactly 10K currently permits deposit with no remaining merchandise", async () => {
  const { database, execute, sqlite } = await createDatabase();
  const buyer = { id: "customer-1", email: "one@example.test" };
  const input = checkoutInput(crypto.randomUUID(), "product-single", "cod");
  try {
    execute("UPDATE products SET price=9999 WHERE id='product-single'");
    await assert.rejects(placeCheckoutUsingDatabase(input, buyer, database, deliveryConfig), /at least 10,000/);
    execute("UPDATE products SET price=10000 WHERE id='product-single'");
    const order = await placeCheckoutUsingDatabase(input, buyer, database, deliveryConfig);
    assert.equal(order?.amount, 10_000);
    assert.equal(order?.balance_due, 0);
    assert.match(String(order?.payment_note), /^10K-\d{6}$/);
  } finally { sqlite.close(); }
});

test("new checkout requires ready services; lost-response retries preserve the saved note and one stock hold during outages", async () => {
  const { database, sqlite } = await createDatabase();
  const buyer = { id: "customer-1", email: "one@example.test" };
  const input = checkoutInput(crypto.randomUUID(), "product-single", "cod");
  const unavailable = { ...deliveryConfig, async beforeReservation() { throw new Error("offline"); } };
  try {
    await assert.rejects(placeCheckoutUsingDatabase(input, buyer, database, unavailable), /offline/);
    assert.equal(sqlite.exec("SELECT COUNT(*) FROM orders")[0].values[0][0], 0);
    assert.equal(sqlite.exec("SELECT stock FROM products WHERE id='product-single'")[0].values[0][0], 1);
    const first = await placeCheckoutUsingDatabase(input, buyer, database, deliveryConfig);
    const replay = await placeCheckoutUsingDatabase(input, buyer, database, unavailable);
    assert.deepEqual(replay, first);
    assert.deepEqual(await placeCheckoutUsingDatabase(input, buyer, database, null), first);
    assert.equal(sqlite.exec("SELECT COUNT(*) FROM payments")[0].values[0][0], 1);
    assert.equal(sqlite.exec("SELECT stock FROM products WHERE id='product-single'")[0].values[0][0], 0);
    assert.equal(await getCheckoutPaymentUsingDatabase(input.requestId, "customer-2", database), null);
  } finally { sqlite.close(); }
});

test("reference collisions roll back and retry without duplicate reservations", async () => {
  const { database, sqlite } = await createDatabase();
  const buyer = { id: "customer-1", email: "one@example.test" };
  try {
    const previous = await placeCheckoutUsingDatabase(checkoutInput(crypto.randomUUID(), "product-75k", "cod"), buyer, database, deliveryConfig);
    const batch = database.batch;
    let attempts = 0;
    database.batch = async (statements) => {
      attempts++;
      if (attempts === 1) statements[0].params[1] = previous?.order_number;
      if (attempts === 2) statements[1].params[4] = previous?.payment_note;
      return batch(statements);
    };
    const current = await placeCheckoutUsingDatabase(checkoutInput(crypto.randomUUID(), "product-75k", "cod"), buyer, database, deliveryConfig);
    assert.notEqual(current?.payment_note, previous?.payment_note);
    assert.equal(attempts, 3);
    assert.equal(sqlite.exec("SELECT COUNT(*) FROM payments")[0].values[0][0], 2);
    assert.equal(sqlite.exec("SELECT stock FROM products WHERE id='product-75k'")[0].values[0][0], 6);
  } finally { sqlite.close(); }
});

test("delivery fields require a real phone format, non-empty address, name, township and Other locality", () => {
  const input = checkoutInput(crypto.randomUUID(), "product-75k", "mmqr");
  for (const invalid of [{ phone: "-----" }, { phone: "not a phone" }, { address: " " }, { name: " " }, { township: "  " }, { city: "other", locality: " " }, { discount: 1 }]) {
    assert.equal(checkoutInputSchema.safeParse({ ...input, ...invalid }).success, false);
  }
  for (const phone of ["+95 9 123-456-789", "၀၉၁၂၃၄၅၆၇၈၉"]) {
    assert.equal(checkoutInputSchema.safeParse({ ...input, phone }).success, true);
  }
});
