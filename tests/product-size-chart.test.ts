import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { productSizeChartSchema } from "../src/schemas/product-size-chart";

const row = { size: "M", chest: 100, waist: null, hip: null, length: 70 };
test("product sizing accepts measured rows and rejects duplicate, empty and invalid data", () => {
  const verify = (rows: unknown[]) => productSizeChartSchema.safeParse({ unit: "cm", rows }).success;
  assert.equal(verify([row]), true);
  assert.equal(verify([]), true);
  for (const rows of [[row, { ...row, size: " m " }], [{ ...row, chest: -1 }], [{ ...row, chest: 1001 }], [{ ...row, chest: null, length: null }], Array(31).fill(row)]) {
    assert.equal(verify(rows), false);
  }
  assert.equal(productSizeChartSchema.safeParse({ unit: "ft", rows: [row] }).success, false);
});

test("migration enforces per-product sizing, known units and valid arrays", async () => {
  const initialize = createRequire(import.meta.url)("sql.js/dist/sql-wasm-inline.js");
  const SQL = await initialize();
  const db = new SQL.Database();
  try {
    db.run("PRAGMA foreign_keys=ON; CREATE TABLE products(id TEXT NOT NULL PRIMARY KEY); INSERT INTO products VALUES ('p');");
    db.exec(await readFile("cloudflare/migrations/0022_product_size_charts.sql", "utf8"));
    db.run("INSERT INTO product_size_charts (product_id, unit, rows_json) VALUES (?,?,?)", ["p", "cm", JSON.stringify([row])]);
    assert.throws(() => db.run("INSERT INTO product_size_charts (product_id, unit, rows_json) VALUES ('missing','cm','[]')"));
    assert.throws(() => db.run("UPDATE product_size_charts SET unit='bad'"));
    assert.throws(() => db.run("UPDATE product_size_charts SET rows_json='{}'"));
    db.run("DELETE FROM products WHERE id='p'");
    assert.deepEqual(db.exec("SELECT * FROM product_size_charts"), []);
  } finally {
    db.close();
  }
});
