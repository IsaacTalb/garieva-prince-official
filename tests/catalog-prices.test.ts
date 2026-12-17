import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { catalogPriceLabel, listCatalogPage } from "../src/lib/db/d1/catalog-list";

type Row = Record<string, unknown>;
type Sqlite = {
  exec(sql: string): void;
  prepare(sql: string): { bind(values: unknown[]): void; step(): boolean; getAsObject(): Row; free(): void };
  close(): void;
};
const init = createRequire(import.meta.url)("sql.js/dist/sql-wasm-inline.js") as () => Promise<{ Database: new () => Sqlite }>;

test("floating catalog prices use only in-stock choices, without changing product paging", async (t) => {
  const { Database } = await init();
  const sqlite = new Database();
  t.after(() => sqlite.close());
  for (const file of (await readdir("cloudflare/migrations")).filter((name) => name.endsWith(".sql")).sort()) {
    sqlite.exec(await readFile(`cloudflare/migrations/${file}`, "utf8"));
  }
  function db(parts: TemplateStringsArray, ...params: unknown[]) {
    const stmt = sqlite.prepare(parts.join("?"));
    try {
      stmt.bind(params);
      const rows: Row[] = [];
      while (stmt.step()) rows.push(stmt.getAsObject());
      return rows;
    } finally {
      stmt.free();
    }
  }
  sqlite.exec(`
    INSERT INTO products (id,name,slug,price,stock,is_active) VALUES
      ('f','Private','private',100,1,0),
      ('e','Winter coat','coat',95000,0,1),
      ('d','Wool jacket','jacket',70000,0,1),
      ('c','Wool hat','hat',15000,4,1),
      ('b','Boots','boots',100000,0,1),
      ('a','Shirt','shirt',60000,2,1);
    INSERT INTO product_variants (id,product_id,price,stock,is_active) VALUES
      ('v1','e',NULL,8,1), ('v2','e',90000,9,1), ('v3','e',80000,0,1),
      ('v4','d',75000,5,1), ('v5','d',55000,4,0),
      ('v6','c',10000,5,0), ('v7','c',12000,0,1);
  `);
  const first = await listCatalogPage(db, "", 2, 0);
  const next = await listCatalogPage(db, "", 3, 2);
  assert.deepEqual([...first, ...next].map(row => [row.slug, catalogPriceLabel(row)]), [
    ["coat", "From 90,000 MMK"], ["jacket", "75,000 MMK"], ["hat", "Sold out"],
    ["boots", "Sold out"], ["shirt", "60,000 MMK"],
  ]);
  assert.deepEqual((await listCatalogPage(db, "WOOL", 1, 1)).map(row => row.slug), ["hat"]);
  assert.deepEqual(await listCatalogPage(db, "' OR 1=1 --", 12, 0), []);
});
