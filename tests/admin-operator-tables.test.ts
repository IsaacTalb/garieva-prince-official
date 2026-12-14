import assert from "node:assert/strict";
import test from "node:test";
import { setCatalogVisibility } from "../src/lib/admin/catalog-visibility";
import { getAdminOrderPage } from "../src/lib/admin/order-table";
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

test("catalog removal retains products with dependencies and archives campaigns", async (context) => {
  const { removeCatalogRecord } = await import("../src/lib/admin/catalog-remove");
  const { db, sqlite } = await fixture();
  context.after(() => sqlite.close());
  await db`INSERT INTO users (id,email) VALUES ('remover','remover@example.test')`;
  await db`INSERT INTO products (id,name,slug,price,is_active) VALUES
    ('unused','Unused','unused',1,0),('used','Used','used',2,0)`;
  await db`INSERT INTO product_variants(id,product_id) VALUES ('ref','used')`;
  assert.equal(await removeCatalogRecord(db, "remover", {resource:"products", id:"used"}), null);
  assert.deepEqual(await removeCatalogRecord(db, "remover", {resource:"products", id:"unused"}), {entity:"product", archived:false});
  await db`INSERT INTO categories(id, name, slug, is_active) VALUES ('category-test','Test','category-test',0)`;
  assert.deepEqual(await removeCatalogRecord(db, "remover", {resource:"categories",id:"category-test"}), {entity:"category", archived:false});
  await db`INSERT INTO drops(id, name, slug, status) VALUES ('drop-test','Drop','drop-test','scheduled')`;
  assert.deepEqual(await removeCatalogRecord(db, "remover", {resource:"drops",id:"drop-test"}), {entity:"drop", archived:true});
  assert.deepEqual(await db`SELECT status FROM drops WHERE id='drop-test' AND deleted_at IS NOT NULL`, [{status:"archived"}]);
  const [log] = await db`SELECT count(*) AS count FROM admin_activity_log WHERE admin_user_id='remover'`;
  assert.equal(log?.count, 3);
});
