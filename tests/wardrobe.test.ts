import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { readdirSync, readFileSync } from "node:fs";
import { getWardrobePurchases } from "../src/lib/db/d1/wardrobe-purchases";

test("private wardrobe separates approved purchases from NFC ownership and never duplicates claimed items", async () => {
  const SQL = await createRequire(import.meta.url)("sql.js/dist/sql-wasm-inline.js")();
  const database = new SQL.Database();
  for (const file of readdirSync("cloudflare/migrations").filter((file) => file.endsWith(".sql")).sort()) {
    database.exec(readFileSync(`cloudflare/migrations/${file}`, "utf8"));
  }
  const db = (strings: TemplateStringsArray, ...args: unknown[]) => {
    const statement = database.prepare(strings.join("?"), args);
    try {
      const rows: Record<string, unknown>[] = [];
      while (statement.step()) rows.push(statement.getAsObject());
      return rows;
    } finally { statement.free(); }
  };
  const purchasesFor = (userId: string) => getWardrobePurchases(db, userId);
  await db`INSERT INTO users (id,email) VALUES ('buyer','buyer@example.test'),('recipient','recipient@example.test'),('empty','empty@example.test')`;
  await db`INSERT INTO products (id,name,slug,price,stock,is_active)
    VALUES ('jacket','Sample Jacket','sample-jacket',1000,6,1),('hidden','Hidden Sample','hidden-sample',1000,0,0)`;
  await db`INSERT INTO product_variants (id,product_id,size,color_name,stock)
    VALUES ('blue-m','jacket','M','Blue',5)`;
  await db`INSERT INTO product_items (id,product_id,variant_id,public_id,serial_number,status)
    VALUES ('jacket-1','jacket','blue-m','piece-jacket-1','GP-001','sold')`;
  await db`INSERT INTO nfc_tags (id,product_item_id,chip_uid,provisioning_status)
    VALUES ('tag-1','jacket-1','04010203','qa_passed')`;
  await db`INSERT INTO orders (id,order_number,user_id,customer_name,customer_email,customer_phone,total_amount,status,payment_status)
    VALUES ('approved','APPROVED','buyer','Buyer','buyer@example.test','0',1000,'paid','approved'),
           ('pending','PENDING','buyer','Buyer','buyer@example.test','0',1000,'pending','pending'),
           ('cancelled','CANCELLED','buyer','Buyer','buyer@example.test','0',1000,'cancelled','approved'),
           ('other','OTHER','recipient','Other','buyer@example.test','0',1000,'paid','approved')`;
  await db`INSERT INTO order_items (id,order_id,product_id,variant_id,product_item_id,quantity,unit_price)
    VALUES ('serial','approved','jacket','blue-m','jacket-1',1,1000),
           ('plain','approved','jacket','blue-m',NULL,2,1000),
           ('not-paid','pending','jacket','blue-m',NULL,1,1000),
           ('not-live','cancelled','jacket','blue-m',NULL,1,1000),
           ('not-theirs','other','jacket','blue-m',NULL,1,1000)`;
  const purchases = await purchasesFor("buyer");
  assert.deepEqual(purchases.map(({ id, quantity, publicId }) => [id, quantity, publicId]), [
    ["plain", 2, null], ["serial", 1, "piece-jacket-1"],
  ]);
  assert.deepEqual(await purchasesFor("empty"), []);
  assert.equal(purchases.find(({ id }) => id === "serial")?.hasActiveClaimCode, false);
  await db`INSERT INTO ownership_claim_codes (id, product_item_id, code_hash, status, expires_at)
    VALUES ('expired','jacket-1','expired-hash','active',datetime('now','-1 day'))`;
  assert.equal((await purchasesFor("buyer")).find(({ id }) => id === "serial")?.hasActiveClaimCode, false);
  await db`UPDATE ownership_claim_codes SET status='expired' WHERE id='expired'`;
  await db`INSERT INTO ownership_claim_codes (id, product_item_id, code_hash, status, expires_at)
    VALUES ('replacement','jacket-1','new-hash','active',datetime('now','+1 day'))`;
  assert.equal((await purchasesFor("buyer")).find(({ id }) => id === "serial")?.hasActiveClaimCode, true);

  await db`INSERT INTO ownerships (id,product_item_id,user_id,acquisition_type)
    VALUES ('first','jacket-1','buyer','original_purchase')`;
  assert.deepEqual((await purchasesFor("buyer")).map(({ id }) => id), ["plain"]);

  await db`UPDATE ownerships SET is_current=0 WHERE id='first'`;
  await db`INSERT INTO ownerships (id,product_item_id,user_id,acquisition_type)
    VALUES ('second','jacket-1','recipient','transfer')`;
  assert.deepEqual((await purchasesFor("buyer")).map(({ id }) => id), ["plain"]);

  database.close();
});

test("wardrobe opens before COD migration and never suggests claiming a deposit-only piece", async () => {
  const SQL = await createRequire(import.meta.url)("sql.js/dist/sql-wasm-inline.js")();
  const database = new SQL.Database();
  try {
    for (const file of readdirSync("cloudflare/migrations").filter((file) => file.endsWith(".sql") && file < "0027").sort()) {
      database.exec(readFileSync(`cloudflare/migrations/${file}`, "utf8"));
    }
    const db = (strings: TemplateStringsArray, ...args: string[]) => {
      const statement = database.prepare(strings.join("?"), args);
      try {
        const rows: Record<string, unknown>[] = [];
        while (statement.step()) rows.push(statement.getAsObject());
        return rows;
      } finally { statement.free(); }
    };
    database.exec(`
      INSERT INTO users(id,email) VALUES ('buyer','buyer@example.test'),('staff','staff@example.test');
      INSERT INTO products(id,name,slug,price,stock) VALUES ('coat','Coat','coat',75000,2);
      INSERT INTO product_items(id,product_id,public_id,serial_number,status) VALUES
        ('bank-item','coat','bank-passport','GP-BANK','sold'),('cod-item','coat','cod-passport','GP-COD','sold');
      INSERT INTO nfc_tags(id,product_item_id,chip_uid,provisioning_status) VALUES
        ('bank-tag','bank-item','04010203','qa_passed'),('cod-tag','cod-item','04010204','qa_passed');
      INSERT INTO orders(id,order_number,user_id,customer_name,customer_email,customer_phone,total_amount,status,payment_status) VALUES
        ('bank','BANK','buyer','Buyer','buyer@example.test','0',75000,'paid','approved'),
        ('cod','COD','buyer','Buyer','buyer@example.test','0',75000,'delivered','approved');
      INSERT INTO order_items(id,order_id,product_id,product_item_id,quantity,unit_price) VALUES
        ('bank-line','bank','coat','bank-item',1,75000),('cod-line','cod','coat','cod-item',1,75000);
      INSERT INTO payments(id,order_id,method,amount,status) VALUES
        ('bank-payment','bank','mmqr',75000,'approved'),('cod-deposit','cod','cod',10000,'approved');
      INSERT INTO checkout_orders(order_id,delivery_address,delivery_option,delivery_fee,payment_reference,payment_note,balance_due) VALUES
        ('cod','Test address','delivery',3000,'COD-123','test',65000);
      INSERT INTO ownership_claim_codes(id,product_item_id,code_hash,status,expires_at) VALUES
        ('bank-code','bank-item','bank-hash','active',datetime('now','+1 day')),
        ('cod-code','cod-item','cod-hash','active',datetime('now','+1 day'));
    `);
    const state = async () => (await getWardrobePurchases(db, "buyer")).map((row) => [
      row.orderId, row.claimServiceAvailable, row.awaitingCodBalance, row.publicId, row.hasActiveClaimCode,
    ]);
    assert.deepEqual(await state(), [
      ["bank", false, false, null, false], ["cod", false, true, null, false],
    ]);
    assert.deepEqual(await getWardrobePurchases(db, "staff"), []);

    database.exec(readFileSync("cloudflare/migrations/0032_checkout_cod_settlement.sql", "utf8"));
    assert.deepEqual(await state(), [
      ["bank", true, false, "bank-passport", true], ["cod", true, true, null, false],
    ]);
    database.exec(`INSERT INTO checkout_cod_settlements
      (order_id,receipt_reference,merchandise_amount,shipping_amount,recorded_by)
      VALUES ('cod','COD-RECEIPT',65000,3000,'staff')`);
    assert.deepEqual(await state(), [
      ["bank", true, false, "bank-passport", true], ["cod", true, false, "cod-passport", true],
    ]);
  } finally {
    database.close();
  }
});
