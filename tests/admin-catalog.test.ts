import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { catalogAdminInput, saveCatalogOperation } from "../src/lib/admin/catalog-management";
import { getAdminDashboardMetrics } from "../src/lib/admin/dashboard";
import { getAdminSectionRecords } from "../src/lib/admin/operations";

type SQLiteValue = string | number | null | Uint8Array;
type SQLiteStatement = {
  bind(values: SQLiteValue[]): void;
  step(): boolean;
  getAsObject(): Record<string, SQLiteValue | undefined>;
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
type CatalogDatabase = Parameters<typeof saveCatalogOperation>[0];

const sqlModule = createRequire(import.meta.url)("sql.js/dist/sql-wasm-inline.js") as SqlJsModule;

async function createDatabase() {
  const initializeSqlJs = typeof sqlModule === "function" ? sqlModule : sqlModule.default;
  if (!initializeSqlJs) throw new TypeError("The SQL.js inline-WASM initializer is unavailable.");
  const SQL = await initializeSqlJs();
  const sqlite = new SQL.Database();
  const migrations = (await readdir(path.resolve("cloudflare", "migrations")))
    .filter((name) => /^\d+.*\.sql$/.test(name))
    .sort();
  for (const migration of migrations) {
    sqlite.exec(await readFile(path.resolve("cloudflare", "migrations", migration), "utf8"));
  }

  const toValues = (values: unknown[]) => values.map((value): SQLiteValue => {
    if (value === null || value === undefined) return null;
    if (typeof value === "string" || typeof value === "number" || value instanceof Uint8Array) {
      return value;
    }
    throw new TypeError(`Unsupported SQLite test value: ${typeof value}`);
  });
  const execute = (query: string, values: unknown[] = []) => {
    const statement = sqlite.prepare(query);
    try {
      statement.bind(toValues(values));
      statement.step();
      return sqlite.getRowsModified();
    } finally {
      statement.free();
    }
  };
  const database: CatalogDatabase = {
    batch: async (statements) => {
      sqlite.exec("BEGIN TRANSACTION");
      try {
        const changes = statements.map(({ query, params }) => execute(query, params));
        sqlite.exec("COMMIT");
        return changes;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const query = (sql: string, values: unknown[] = []) => {
    const statement = sqlite.prepare(sql);
    try {
      statement.bind(toValues(values));
      const rows: Record<string, SQLiteValue | undefined>[] = [];
      while (statement.step()) rows.push(statement.getAsObject());
      return rows;
    } finally {
      statement.free();
    }
  };
  return { database, execute, query, sqlite };
}

function parseCatalogInput(input: unknown) {
  const parsed = catalogAdminInput.safeParse(input);
  if (!parsed.success) throw parsed.error;
  return parsed.data;
}

test("catalog edits hide and archive records without deleting their history and audit the result", async () => {
  const { database, execute, query, sqlite } = await createDatabase();
  try {
    execute("INSERT INTO products (id,name,slug,price,stock) VALUES (?,?,?,?,?)",
      ["product-1", "Coat", "coat", 75_000, 3]);
    execute("INSERT INTO categories (id,name,slug) VALUES (?,?,?)", ["category-1", "Outerwear", "outerwear"]);
    execute("INSERT INTO collections (id,name,slug,status) VALUES (?,?,?,?)",
      ["collection-1", "Winter", "winter", "published"]);

    assert.equal(await saveCatalogOperation(database, "admin-1", parseCatalogInput({
      action: "product", id: "product-1", name: "Coat", slug: "coat", description: "", price: 75_000, active: false,
    })), true);
    assert.equal(await saveCatalogOperation(database, "admin-1", parseCatalogInput({
      action: "category", id: "category-1", name: "Outerwear", slug: "outerwear", active: false,
    })), true);
    assert.equal(await saveCatalogOperation(database, "admin-1", parseCatalogInput({
      action: "campaign", table: "collections", id: "collection-1", name: "Winter", slug: "winter",
      description: "", status: "archived",
    })), true);

    assert.equal(query("SELECT is_active FROM products WHERE id='product-1'")[0].is_active, 0);
    assert.equal(query("SELECT is_active FROM categories WHERE id='category-1'")[0].is_active, 0);
    assert.equal(query("SELECT status FROM collections WHERE id='collection-1'")[0].status, "archived");
    const events = query("SELECT action, after_json FROM audit_logs ORDER BY rowid");
    assert.deepEqual(events.map((event) => event.action), ["product", "category", "campaign"]);
    assert.deepEqual(JSON.parse(String(events[0].after_json)), {
      name: "Coat", slug: "coat", description: "", price: 75_000, active: false,
    });
    assert.equal(JSON.parse(String(events[2].after_json)).status, "archived");
  } finally {
    sqlite.close();
  }
});

test("variant visibility preserves references and deletion requires every dependency check to pass", async () => {
  const { database, execute, query, sqlite } = await createDatabase();
  try {
    execute("INSERT INTO products (id,name,slug,price) VALUES (?,?,?,?)", ["product-1", "Coat", "coat", 75_000]);
    execute("INSERT INTO product_variants (id,product_id,size,stock) VALUES (?,?,?,?)",
      ["variant-used", "product-1", "M", 0]);
    execute("INSERT INTO order_items (id,order_id,product_id,variant_id,quantity,unit_price) VALUES (?,?,?,?,?,?)",
      ["item-1", "order-1", "product-1", "variant-used", 1, 75_000]);

    assert.equal(await saveCatalogOperation(database, "admin-1", parseCatalogInput({
      action: "variant", id: "variant-used", productId: "product-1", size: "M", color: "", price: null, active: false,
    })), true);
    assert.equal(query("SELECT is_active FROM product_variants WHERE id='variant-used'")[0].is_active, 0);
    assert.equal(query("SELECT variant_id FROM order_items WHERE id='item-1'")[0].variant_id, "variant-used");
    assert.equal(await saveCatalogOperation(database, "admin-1", parseCatalogInput({
      action: "delete_variant", id: "variant-used",
    })), false);

    execute("INSERT INTO product_variants (id,product_id,size,stock) VALUES (?,?,?,?)",
      ["variant-audited", "product-1", "S", 0]);
    execute("INSERT INTO audit_logs (id,entity_type,entity_id,action) VALUES (?,?,?,?)",
      ["audit-variant", "variant_stock", "variant-audited", "stock_updated"]);
    assert.equal(await saveCatalogOperation(database, "admin-1", parseCatalogInput({
      action: "delete_variant", id: "variant-audited",
    })), false);

    execute("INSERT INTO product_variants (id,product_id,size,stock) VALUES (?,?,?,?)",
      ["variant-unused", "product-1", "XL", 0]);
    assert.equal(await saveCatalogOperation(database, "admin-1", parseCatalogInput({
      action: "delete_variant", id: "variant-unused",
    })), true);
    assert.equal(query("SELECT id FROM product_variants WHERE id='variant-unused'").length, 0);
    const deletion = query("SELECT after_json FROM audit_logs WHERE action='delete_variant'");
    assert.deepEqual(JSON.parse(String(deletion[0].after_json)), { deleted: true });
  } finally {
    sqlite.close();
  }
});

test("admin role grants remain restricted to super-admin actors", async () => {
  const { database, execute, query, sqlite } = await createDatabase();
  try {
    execute("INSERT INTO users (id,email,email_verified_at) VALUES (?,?,datetime('now'))",
      ["target-1", "target@example.test"]);
    execute("INSERT INTO admins (id,user_id,role) VALUES (?,?,?)", ["super-1", "super-user", "super_admin"]);
    const input = parseCatalogInput({
      action: "grant_role", email: "target@example.test", role: "manager",
    });

    assert.equal(await saveCatalogOperation(database, "ordinary-user", input), false);
    assert.equal(await saveCatalogOperation(database, "super-user", input), true);
    assert.equal(query("SELECT role FROM admins WHERE user_id='target-1'")[0].role, "manager");
  } finally {
    sqlite.close();
  }
});

test("admin overview distinguishes missing catalog tables from empty tables", async () => {
  const initializeSqlJs = typeof sqlModule === "function" ? sqlModule : sqlModule.default;
  if (!initializeSqlJs) throw new TypeError("The SQL.js inline-WASM initializer is unavailable.");
  const SQL = await initializeSqlJs();
  const sqlite = new SQL.Database();
  try {
    sqlite.exec(`
      CREATE TABLE products (is_active INTEGER NOT NULL, stock INTEGER NOT NULL);
      INSERT INTO products (is_active, stock) VALUES (1, 4), (0, 3);
      CREATE TABLE product_variants (stock INTEGER NOT NULL);
    `);
    const database = async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.reduce(
        (text, part, index) => text + (index ? "?" : "") + part,
        "",
      );
      const statement = sqlite.prepare(sql);
      statement.bind(values as SQLiteValue[]);
      const rows: Record<string, SQLiteValue | undefined>[] = [];
      try {
        while (statement.step()) rows.push(statement.getAsObject());
      } finally {
        statement.free();
      }
      return rows;
    };

    const metrics = await getAdminDashboardMetrics(database);
    assert.deepEqual(metrics.products, {
      available: true,
      total: 2,
      visible: 1,
    });
    assert.equal(metrics.collections.available, false);
    assert.equal(metrics.drops.available, false);
    assert.equal(metrics.inventory.available, false);
    assert.equal(await getAdminSectionRecords(database, "inventory"), null);
    assert.equal(await getAdminSectionRecords(database, "collections"), null);
  } finally {
    sqlite.close();
  }
});
