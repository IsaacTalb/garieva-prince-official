import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import type { DatabaseBatchStatement } from "../src/lib/db/d1/client";
import { garmentRegistrationSchema, GarmentRegistrationConflict, registerPhysicalGarments } from "../src/lib/nfc/item-registration";

type Statement = { bind(values: unknown[]): void; step(): boolean; free(): void };
type FixtureSql = {
  close(): void;
  exec(sql: string): { values: unknown[][] }[];
  prepare(sql: string): Statement;
  getRowsModified(): number;
};
const initialize = createRequire(import.meta.url)("sql.js/dist/sql-wasm-inline.js") as
  () => Promise<{ Database: new () => FixtureSql }>;

test("registration normalizes serials and rejects case duplicates or unrelated fields", () => {
  const valid = { productId: "coat", variantId: null, serials: [" gp-001 ", "GP_002"] };
  assert.deepEqual(garmentRegistrationSchema.parse(valid).serials, ["GP-001", "GP_002"]);
  assert.equal(garmentRegistrationSchema.safeParse({ ...valid, serials: ["gp-1", "GP-1"] }).success, false);
  assert.equal(garmentRegistrationSchema.safeParse({ ...valid, serials: ["https://example.com"] }).success, false);
  assert.equal(garmentRegistrationSchema.safeParse({ ...valid, serials: Array.from({ length: 26 }, (_, i) => "GP-" + i) }).success, false);
  assert.equal(garmentRegistrationSchema.safeParse({ ...valid, status: "provisioned" }).success, false);
});

test("registering a batch creates only manufacturing identities and atomic activity rows", async () => {
  const { Database } = await initialize();
  const sql = new Database();
  try {
    for (const migration of ["0001_core", "0019_variant_visibility", "0021_cms_content_and_activity", "0024_product_catalog_archival"]) {
      sql.exec(readFileSync("cloudflare/migrations/" + migration + ".sql", "utf8"));
    }
    sql.exec(`PRAGMA foreign_keys=ON;
      INSERT INTO users (id,email) VALUES ('admin','admin@example.test');
      INSERT INTO products (id,name,slug,price,stock) VALUES ('coat','Test Coat','coat',75000,4), ('shirt','Test Shirt','shirt',50000,2);
      INSERT INTO product_variants (id,product_id,stock,is_active) VALUES ('coat-black','coat',4,1), ('coat-hidden','coat',0,0), ('shirt-large','shirt',2,1);
      INSERT INTO product_items (id,public_id,product_id,serial_number) VALUES ('legacy','legacy-public','coat','gp-legacy');`);

    const db = { async batch(statements: DatabaseBatchStatement[]) {
      sql.exec("BEGIN");
      try {
        const counts = statements.map(({ query, params }) => {
          const statement = sql.prepare(query);
          try {
            statement.bind(params);
            statement.step();
            return sql.getRowsModified();
          } finally {
            statement.free();
          }
        });
        sql.exec("COMMIT");
        return counts;
      } catch (error) {
        sql.exec("ROLLBACK");
        throw error;
      }
    } };
    const request = { productId: "coat", variantId: "coat-black" };
    const items = await registerPhysicalGarments(db, "admin", { ...request, serials: ["GP-001", "GP-002"] });
    assert.equal(items.length, 2);
    assert.match(items[0].publicId, /^[0-9a-f-]{36}$/);
    assert.notEqual(items[0].id, items[0].publicId);
    assert.deepEqual(sql.exec("SELECT serial_number, variant_id, status FROM product_items WHERE id != 'legacy' ORDER BY serial_number")[0].values,
      [["GP-001", "coat-black", "manufacturing"], ["GP-002", "coat-black", "manufacturing"]]);

    await assert.rejects(registerPhysicalGarments(db, "admin", { ...request, serials: ["GP-003", "GP-LEGACY"] }), GarmentRegistrationConflict);
    for (const variantId of ["shirt-large", "coat-hidden", null]) {
      await assert.rejects(registerPhysicalGarments(db, "admin", { ...request, variantId, serials: ["GP-003"] }), GarmentRegistrationConflict);
    }
    await assert.rejects(registerPhysicalGarments(db, "no-admin", { ...request, serials: ["GP-003"] }));
    assert.deepEqual(sql.exec("SELECT count(*) FROM product_items")[0].values, [[3]]);
    assert.deepEqual(sql.exec("SELECT count(*) FROM admin_activity_log WHERE admin_user_id='admin' AND action='created'")[0].values, [[2]]);
    assert.deepEqual(sql.exec("SELECT count(*) FROM nfc_tags")[0].values, [[0]]);
    assert.deepEqual(sql.exec("SELECT count(*) FROM order_items")[0].values, [[0]]);
    assert.deepEqual(sql.exec("SELECT count(*) FROM ownerships")[0].values, [[0]]);
    assert.deepEqual(sql.exec("SELECT stock FROM products WHERE id='coat'")[0].values, [[4]]);
  } finally {
    sql.close();
  }
});
