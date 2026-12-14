import assert from "node:assert/strict";
import test from "node:test";
import { setCatalogVisibility } from "../src/lib/admin/catalog-visibility";
import { getAdminOrderPage } from "../src/lib/admin/order-table";
import { getAdminRecordPage } from "../src/lib/admin/operations";
import { createRequire } from "node:module";
import { readFile, readdir } from "node:fs/promises";

type SQLRow = Record<string, string | number | null>;
type SQLStatement = {bind(params: unknown[]): void; step(): boolean; getAsObject(): SQLRow; free(): void};
type SQLite = {exec(query: string): void; prepare(query: string): SQLStatement; getRowsModified(): number; close(): void};
const initializeSQL = createRequire(import.meta.url)("sql.js/dist/sql-wasm-inline.js") as
  () => Promise<{ Database: new () => SQLite }>;

async function fixture() {
  const { Database } = await initializeSQL();
  const sqlite = new Database();
  for (const file of (await readdir("cloudflare/migrations")).filter((file) => file.endsWith(".sql")).sort()) {
    sqlite.exec(await readFile(`cloudflare/migrations/${file}`, "utf8"));
  }
  function execute(sql: string, params: unknown[]) {
    const statement = sqlite.prepare(sql);
    try {
      statement.bind(params);
      const rows: SQLRow[] = [];
      while (statement.step()) rows.push(statement.getAsObject());
      return rows;
    } finally {
      statement.free();
    }
  }
  const db = Object.assign(async (parts: TemplateStringsArray, ...params: unknown[]) => execute(parts.join("?"), params), {
    async batch(statements: {query: string; params: unknown[]}[]) {
      sqlite.exec("BEGIN TRANSACTION");
      try {
        const counts = statements.map(({ query, params }) => {
          execute(query, params);
          return sqlite.getRowsModified();
        });
        sqlite.exec("COMMIT");
        return counts;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  });
  return { db, sqlite };
}

test("order search and sorting operate across all rows before pagination", async (context) => {
  const { db, sqlite } = await fixture();
  context.after(() => sqlite.close());
  const orders = Array.from({ length: 32 }, (_, index) => ({
    query: `INSERT INTO orders (id,order_number,customer_name,customer_email,customer_phone,total_amount,status,payment_status,tracking_number)
      VALUES (?, ?, 'Test buyer', 'fixture@example.test', '', ?, ?, ?, ?)`,
    params: [
      `table-fixture-${index}`, `TEST-${index}`, index * 100,
      index === 1 ? "shipped" : "pending", index === 1 ? "approved" : "pending",
      index === 1 ? "TRACK%1" : "TRACKx1",
    ],
  }));
  await db.batch(orders);
  const first = await getAdminOrderPage(db, { sort: "total_amount", direction: "desc" }, false);
  assert.equal(first.total, 32);
  assert.equal(first.records.length, 25);
  assert.equal(first.records[0].total_amount, 3100);
  const second = await getAdminOrderPage(db, { sort: "total_amount", direction: "desc", page: "2" }, false);
  assert.equal(second.records.length, 7);
  assert.equal(second.records[0].total_amount, 600);
  const match = await getAdminOrderPage(db, { q: "TRACK%1", status: "shipped", payment: "approved" }, false);
  assert.deepEqual(match.records.map((record) => record.order_number), ["TEST-1"]);
  const safe = await getAdminOrderPage(db, { q: "' OR 1=1 --", sort: "id desc; DROP TABLE orders" }, false);
  assert.equal(safe.total, 0);
});

test("bulk catalog visibility is non-destructive and logs only changed records", async (context) => {
  const { db, sqlite } = await fixture();
  context.after(() => sqlite.close());
  await db`INSERT INTO users (id,email) VALUES ('table-operator','operator@example.test')`;
  await db`INSERT INTO products (id,name,slug,price,is_active) VALUES
    ('table-product-on','Active','table-product-on',100,1),
    ('table-product-off','Hidden','table-product-off',200,0)`;
  const ids = ["table-product-on", "table-product-off", "table-product-on", "missing"];
  assert.equal(await setCatalogVisibility(db, "table-operator", { resource: "products", ids, active: false }), 1);
  assert.equal(await setCatalogVisibility(db, "table-operator", { resource: "products", ids, active: false }), 0);
  const changed = await db`SELECT id, price, is_active FROM products WHERE id LIKE 'table-product-%' ORDER BY id`;
  assert.deepEqual(changed, [
    { id: "table-product-off", price: 200, is_active: 0 },
    { id: "table-product-on", price: 100, is_active: 0 },
  ]);
  const log = await db`SELECT action, entity_type, entity_id FROM admin_activity_log WHERE admin_user_id = 'table-operator'`;
  assert.deepEqual(log, [{ action: "updated", entity_type: "product", entity_id: "table-product-on" }]);
  const audit = await db`SELECT action FROM audit_logs WHERE actor_user_id = 'table-operator'`;
  assert.deepEqual(audit, [{ action: "visibility_updated" }]);
});

test("catalog removal keeps product history and archives products only once stock reaches zero", async (context) => {
  const { removeCatalogRecord } = await import("../src/lib/admin/catalog-remove");
  const { db, sqlite } = await fixture();
  context.after(() => sqlite.close());
  await db`INSERT INTO users (id,email) VALUES ('remover','remover@example.test')`;
  await db`INSERT INTO products (id,name,slug,price,is_active,stock) VALUES
    ('unused','Unused','unused',1,0,0),('used','Used','used',2,1,0),('in-stock','Stocked','stocked',3,0,1)`;
  await db`INSERT INTO product_variants(id,product_id,stock,is_active) VALUES ('ref','used',2,0)`;
  await db`INSERT INTO product_images(id,product_id,media_type,url) VALUES ('photo','used','image','https://example.test/catalog.jpg')`;
  await db`INSERT INTO product_items(id,product_id,variant_id,public_id,serial_number) VALUES ('item','used','ref','public-used','serial-used')`;
  await db`INSERT INTO orders(id,order_number,customer_name,customer_email,customer_phone,total_amount) VALUES
    ('archive-order','ARCHIVE-TEST','Test buyer','buyer@example.test','',2)`;
  await db`INSERT INTO order_items(id,order_id,product_id,variant_id,quantity,unit_price) VALUES ('archive-line','archive-order','used','ref',1,2)`;
  await db`INSERT INTO checkout_orders(order_id,delivery_address,delivery_option,delivery_fee,payment_reference,payment_note,balance_due) VALUES
    ('archive-order','Test','Test',0,'archive-pay','Test',0)`;
  await db`INSERT INTO drops(id, name, slug, status) VALUES ('drop-test','Drop','drop-test','scheduled')`;
  await db`INSERT INTO drop_products(drop_id,product_id) VALUES ('drop-test','used')`;
  assert.equal(await removeCatalogRecord(db, "remover", {resource:"products", id:"in-stock"}), null);
  assert.equal(await removeCatalogRecord(db, "remover", {resource:"products", id:"used"}), null);
  await db`UPDATE product_variants SET stock=0 WHERE id='ref'`;
  assert.equal(await removeCatalogRecord(db, "remover", {resource:"products", id:"used"}), null);
  await db`UPDATE orders SET status='delivered' WHERE id='archive-order'`;
  assert.deepEqual(await removeCatalogRecord(db, "remover", {resource:"products", id:"used"}), {entity:"product", archived:true});
  assert.equal(await removeCatalogRecord(db, "remover", {resource:"products", id:"used"}), null);
  assert.deepEqual(await removeCatalogRecord(db, "remover", {resource:"products", id:"unused"}), {entity:"product", archived:true});
  assert.deepEqual(await db`SELECT is_active, catalog_removed_at IS NOT NULL AS removed FROM products WHERE id='used'`, [{is_active:0, removed:1}]);
  assert.deepEqual(await db`SELECT product_id, variant_id FROM order_items WHERE id='archive-line'`, [{product_id:"used",variant_id:"ref"}]);
  assert.deepEqual(await db`SELECT product_images.id AS photo_id, product_items.id AS item_id, drop_products.drop_id FROM product_variants
    JOIN product_images USING(product_id) JOIN product_items USING(product_id) JOIN drop_products USING(product_id) WHERE product_variants.id='ref'`,
    [{photo_id:"photo", item_id:"item", drop_id:"drop-test"}]);
  assert.equal((await getAdminRecordPage(db, "products", {q:"used"})).total, 0);
  assert.equal((await getAdminRecordPage(db, "inventory", {})).total, 0);
  assert.equal(await setCatalogVisibility(db, "remover", {resource:"products",ids:["used"],active:true}), 0);
  await db`INSERT INTO categories(id, name, slug, is_active) VALUES ('category-test','Test','category-test',0)`;
  assert.deepEqual(await removeCatalogRecord(db, "remover", {resource:"categories",id:"category-test"}), {entity:"category", archived:false});
  assert.deepEqual(await removeCatalogRecord(db, "remover", {resource:"drops",id:"drop-test"}), {entity:"drop", archived:true});
  assert.deepEqual(await db`SELECT status FROM drops WHERE id='drop-test' AND deleted_at IS NOT NULL`, [{status:"archived"}]);
  const [log] = await db`SELECT count(*) AS count FROM admin_activity_log WHERE admin_user_id='remover'`;
  assert.equal(log?.count, 4);
});
