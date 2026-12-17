import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { savePackingLabel, saveStock, operation } from "../src/lib/admin/workspace-operations";
import { catalogAdminInput, saveCatalogOperation } from "../src/lib/admin/catalog-management";
import { getAdminDashboardMetrics, getOperationalMetrics } from "../src/lib/admin/dashboard";
import { getAdminSectionRecords, getAdminRecordPage, adminSections, type AdminSection } from "../src/lib/admin/operations";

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

test("server record pages search beyond 100 records, sort, clamp and bind hostile input", async () => {
  const { execute, query, sqlite } = await createDatabase();
  try {
    for (let i = 0; i < 121; i++) {
      execute("INSERT INTO products (id,name,slug,price,stock) VALUES (?,?,?,?,?)", [String(i).padStart(3, "0"), `Product ${String(i).padStart(3, "0")}`, `product-${i}`, 100, 1]);
    }
    const db = (strings: TemplateStringsArray, ...values: unknown[]) => query(strings.join("?"), values);
    const first = await getAdminRecordPage(db, "products", {});
    assert.equal(first.total, 121);
    execute("UPDATE products SET is_active=0 WHERE id='120'");
    assert.equal((await getAdminRecordPage(db, "products", { visibility: "hidden" })).total, 1);
    assert.equal((await getAdminRecordPage(db, "products", { visibility: "visible" })).total, 120);
    assert.equal(first.records?.length, 25);
    assert.equal(first.records?.[0].name, "Product 000");
    const last = await getAdminRecordPage(db, "products", { page: 999 });
    assert.equal(last.page, 5);
    assert.equal(last.records?.length, 21);
    const found = await getAdminRecordPage(db, "products", { q: "Product 120" });
    assert.equal(found.total, 1);
    const descending = await getAdminRecordPage(db, "products", { direction: "desc" });
    assert.equal(descending.records?.[0].name, "Product 120");
    const hostile = await getAdminRecordPage(db, "products", { q: "%' OR 1=1 --", sort: "name; DROP TABLE products", page: -2 });
    assert.equal(hostile.total, 0);
    assert.equal(hostile.query.sort, "name");
    assert.equal(query("SELECT COUNT(*) AS count FROM products")[0].count, 121);
    assert.equal((await getAdminRecordPage(db, "products", { q: "%" })).total, 0);
  } finally { sqlite.close(); }
});

test("operational metrics report unavailable storage and count only verified cash", async () => {
  const { execute, query, sqlite } = await createDatabase();
  const db = (strings: TemplateStringsArray, ...values: unknown[]) => query(strings.join("?"), values);
  try {
    assert.equal((await getOperationalMetrics(async () => [])).verifiedReceipts, null);
    execute("INSERT INTO orders (id,order_number,customer_name,customer_email,customer_phone,total_amount,status,payment_status) VALUES ('paid','paid','Test','test@example.test','123',75000,'paid','approved'),('pending','pending','Test','test@example.test','123',75000,'pending','pending')");
    execute("INSERT INTO checkout_orders (order_id,delivery_address,delivery_option,delivery_fee,payment_reference,payment_note,verified_transaction,balance_due) VALUES ('paid','test','cod',0,'ref','Deposit','bank-1',65000)");
    execute("INSERT INTO payments (id,order_id,method,amount,status,reviewed_at) VALUES ('p1','paid','mmqr',10000,'approved',datetime('now')),('p2','pending','mmqr',75000,'pending',NULL)");
    const result = await getOperationalMetrics(db);
    assert.equal(result.verifiedReceipts, 10000);
    assert.equal(result.paidOrders, 1);
    assert.equal(result.failedEmails, 0);
    assert.equal((await getOperationalMetrics(db, { from: "2999-01-01" })).verifiedReceipts, 0);
    assert.equal((await getOperationalMetrics(db, { from: "invalid", to: ["bad"] })).verifiedReceipts, 10000);
    assert.equal(result.nfc?.registered, 0);
  } finally { sqlite.close(); }
});

test("all record sections execute allowlisted pagination and empty filters without SQL interception", async () => {
  const { execute, query, sqlite } = await createDatabase();
  const db = (strings: TemplateStringsArray, ...values: unknown[]) => query(strings.join("?"), values);
  try {
    for (const section of Object.keys(adminSections) as AdminSection[]) {
      const result = await getAdminRecordPage(db, section, { q: "nonexistent", page: 800, sort: "status", status: "published", stock: "out-of-stock" });
      assert.deepEqual(result.records, [], section);
      assert.equal(result.total, 0, section);
      assert.equal(result.page, 1, section);
      assert.equal((await getAdminRecordPage(db, section, { q: ["bad"], direction: "desc;--" })).query.q, "");
    }
    for (let i = 0; i < 31; i++) {
      execute("INSERT INTO collections (id,name,slug,status) VALUES (?,?,?,?)", [String(i).padStart(3,"0"), "Duplicate", `collection-${i}`, i === 30 ? "published" : "draft"]);
      execute("INSERT INTO products (id,name,slug,price,stock) VALUES (?,?,?,?,?)", [String(i).padStart(3,"0"), "Duplicate", `p-${i}`, 100, i === 30 ? 0 : 10]);
    }
    const campaigns = await getAdminRecordPage(db, "collections", { status: "published" });
    assert.equal(campaigns.total, 1); assert.equal(campaigns.records?.[0].id, "030");
    const stock = await getAdminRecordPage(db, "products", { stock: "out-of-stock" });
    assert.equal(stock.total, 1); assert.equal(stock.records?.[0].id, "030");
    const first = await getAdminRecordPage(db, "products", {});
    const second = await getAdminRecordPage(db, "products", { page: 2 });
    assert.equal(first.records?.[24].id, "024"); assert.equal(second.records?.[0].id, "025");
  } finally { sqlite.close(); }
});

test("variant color swatches inherit and update across sizes of one product only", async () => {
  const { database, execute, query, sqlite } = await createDatabase();
  try {
    execute("INSERT INTO products (id,name,slug,price) VALUES ('a','A','a',100),('b','B','b',100)");
    const create = (productId: string, size: string, color: string, colorHex?: string) =>
      parseCatalogInput({ action: "variant", productId, size, color, colorHex, price: null, active: true });
    assert.equal(await saveCatalogOperation(database, "operator", create("a", "S", "Midnight", "#AA1122"), "a-s"), true);
    assert.equal(await saveCatalogOperation(database, "operator", create("a", "M", "midnight"), "a-m"), true);
    assert.equal(await saveCatalogOperation(database, "operator", create("b", "L", "Midnight", "#55ff11"), "b-l"), true);
    assert.equal(await saveCatalogOperation(database, "operator", create("a", "XL", "MIDNIGHT", "#3322ff"), "a-xl"), true);
    assert.deepEqual(query("SELECT id,color_hex,stock FROM product_variants ORDER BY id"), [
      { id: "a-m", color_hex: "#3322ff", stock: 0 },
      { id: "a-s", color_hex: "#3322ff", stock: 0 },
      { id: "a-xl", color_hex: "#3322ff", stock: 0 },
      { id: "b-l", color_hex: "#55ff11", stock: 0 },
    ]);
    assert.throws(() => create("a", "M", "midnight", "red"));
    assert.throws(() => create("a", "M", "", "#3322ff"));
  } finally {
    sqlite.close();
  }
});

test("admin variants keep independent starting quantities and reject duplicate color/size combinations", async () => {
  const { database, execute, query, sqlite } = await createDatabase();
  try {
    execute("INSERT INTO products (id,name,slug,price) VALUES (?,?,?,?)", ["jacket", "Jacket", "jacket", 100]);
    const add = (id: string, color: string, size: string, initialStock: number) => saveCatalogOperation(
      database, "actor", parseCatalogInput({ action: "variant", productId: "jacket", color, size, initialStock, price: null, active: true }), id,
    );
    assert.equal(await add("black-m", "Black", "M", 14), true);
    assert.equal(await add("blue-m", "Blue", "M", 16), true);
    assert.equal(await add("blue-xl", "Blue", "XL", 20), true);
    assert.equal(await add("duplicate", " blue ", "m", 99), false);
    assert.deepEqual(query("SELECT id,stock FROM product_variants ORDER BY id"), [
      { id: "black-m", stock: 14 }, { id: "blue-m", stock: 16 }, { id: "blue-xl", stock: 20 },
    ]);
    assert.equal(await saveCatalogOperation(database, "actor", parseCatalogInput({
      action: "variant", id: "black-m", productId: "jacket", color: "Blue", size: "M", price: null, active: true,
    })), false);
    assert.equal(catalogAdminInput.safeParse({
      action: "variant", id: "blue-m", productId: "jacket", color: "Blue", size: "M", initialStock: 99, price: null, active: true,
    }).success, false);
  } finally { sqlite.close(); }
});

test("catalog generates collision-safe handles and preserves them when names change", async () => {
  const { database, query, sqlite } = await createDatabase();
  try {
    const create = { action: "product", name: "Café Coat", description: "", price: 100, active: true } as const;
    for (const id of ["first", "second", "third"]) {
      assert.equal(await saveCatalogOperation(database, "staff", parseCatalogInput(create), id), true);
    }
    assert.deepEqual(query("SELECT slug FROM products ORDER BY slug").map(row => row.slug), [
      "cafe-coat", "cafe-coat-1", "cafe-coat-2",
    ]);
    assert.equal(await saveCatalogOperation(database, "staff", parseCatalogInput({
      ...create, id: "second", name: "A different name", slug: "attempted-override",
    })), true);
    assert.equal(query("SELECT slug FROM products WHERE id='second'")[0].slug, "cafe-coat-1");
    assert.equal(await saveCatalogOperation(database, "staff", parseCatalogInput({
      action: "campaign", table: "drops", name: "Winter 2026", description: "", status: "scheduled", opensAt: "2026-12-01T00:00:00Z",
    })), true);
    assert.equal(query("SELECT slug FROM drops")[0].slug, "winter-2026");
  } finally {
    sqlite.close();
  }
});

test("stale stock edits cannot undo a checkout reservation or another keeper's change", async () => {
  const { database, execute, query, sqlite } = await createDatabase();
  try {
    execute("INSERT INTO products (id,name,slug,price,stock) VALUES ('p','Coat','coat',75000,3), ('q','Tee','tee',50000,3)");
    execute("INSERT INTO product_variants (id,product_id,size,stock) VALUES ('v','p','M',3)");
    execute(`INSERT INTO orders (id,order_number,customer_name,customer_email,customer_phone,total_amount)
      VALUES ('o','GP-test','Sample','example@example.invalid','100',75000)`);
    execute(`INSERT INTO checkout_orders (order_id,delivery_address,delivery_option,delivery_fee,payment_reference,payment_note,balance_due)
      VALUES ('o','Sample address','standard',0,'GP-test','75K-123456',0)`);
    const variant = { action: "variant_stock", id: "v", stock: 9, expectedStock: 3 } as const;
    const product = { action: "product_stock", id: "q", stock: 5, expectedStock: 3 } as const;
    assert.equal(operation.safeParse({ ...product, expectedStock: undefined }).success, false);
    execute("INSERT INTO order_items (id,order_id,product_id,variant_id,quantity,unit_price) VALUES ('i','o','p','v',1,75000)");
    assert.equal(await saveStock(database, "keeper", variant, true), false);
    assert.equal(query("SELECT stock FROM product_variants")[0].stock, 2);
    assert.equal(await saveStock(database, "keeper", { ...variant, expectedStock: 2 }, true), true);
    const writes = await Promise.all([5, 7].map(stock => saveStock(database, "keeper", { ...product, stock }, true)));
    assert.deepEqual(writes, [true, false]);
    assert.equal(query("SELECT stock FROM products WHERE id='q'")[0].stock, 5);
    assert.equal(await saveStock(database, "keeper", { ...product, id: "p" }, true), false);
    execute("UPDATE product_variants SET is_active=0 WHERE id='v'");
    assert.equal(await saveStock(database, "keeper", { ...variant, expectedStock: 9 }, true), false);
    assert.equal(query("SELECT * FROM audit_logs WHERE action='stock_updated'").length, 2);
  } finally {
    sqlite.close();
  }
});

test("packing saves tracking only on approved, unshipped orders without changing payment or shipping state", async () => {
  const { database, execute, query, sqlite } = await createDatabase();
  try {
    execute(`INSERT INTO orders (id,order_number,customer_name,customer_email,customer_phone,total_amount)
      VALUES ('o','GP-test','Sample','example@example.invalid','100',75000)`);
    const label = { action: "tracking", id: "o", courier: "Test", trackingNumber: "GP-123",
      expectedCourier: null, expectedTracking: null } as const;
    assert.equal(operation.safeParse({ ...label, payment_status: "approved" }).success, false);
    assert.equal(await savePackingLabel(database, "operator", label), false);
    execute("UPDATE orders SET status='paid', payment_status='approved'");
    assert.equal(await savePackingLabel(database, "operator", label), true);
    assert.equal(await savePackingLabel(database, "operator", { ...label, trackingNumber: "GP-456" }), false);
    assert.deepEqual(query("SELECT status,payment_status,tracking_number FROM orders")[0],
      { status: "paid", payment_status: "approved", tracking_number: "GP-123" });
    execute("UPDATE orders SET status='shipped'");
    assert.equal(await savePackingLabel(database, "operator", {
      ...label, expectedCourier: label.courier, expectedTracking: label.trackingNumber, trackingNumber: "GP-789",
    }), false);
    assert.equal(query("SELECT * FROM audit_logs WHERE action='tracking_updated'").length, 1);
  } finally {
    sqlite.close();
  }
});

test("product creation saves all color sizes atomically, including price overrides, sold-out and audit rows", async () => {
  const { database, query, execute, sqlite } = await createDatabase();
  try {
    const row = (size: string, initialStock: number, price: number | null = null) => ({ size, initialStock, price });
    const groups = [
      { color: "Black", colorHex: "#111111", sizes: [row("M", 14), row("L", 18), row("XL", 0)] },
      { color: "Blue", colorHex: "#0000FF", sizes: [row("M", 16), row("L", 19), row("XL", 20, 160000)] },
    ];
    const payload = { action: "product", name: "Jacket", description: "", price: 150000, active: true, groups };
    const id = crypto.randomUUID();
    assert.equal(await saveCatalogOperation(database, "admin", parseCatalogInput(payload), id), true);
    assert.deepEqual(query(`SELECT v.color_name, v.size, v.stock, COALESCE(v.price,p.price) AS price
      FROM product_variants v JOIN products p ON v.product_id=p.id WHERE v.is_active=1 ORDER BY v.rowid`),
      groups.flatMap(group => group.sizes.map(item => ({
        color_name: group.color, size: item.size, stock: item.initialStock, price: item.price ?? 150000,
      }))));
    const db = async (strings: TemplateStringsArray, ...params: unknown[]) => query(strings.join("?"), params);
    const list = await getAdminRecordPage(db, "products", { stock: "in-stock" });
    assert.equal(list.records?.[0].stock, 87);
    assert.equal(list.records?.[0].has_variants, 1);
    assert.equal(query("SELECT * FROM audit_logs WHERE action='variant'").length, 6);
    const add = (sizes: ReturnType<typeof row>[]) => parseCatalogInput({
      action: "add_sizes", productId: id, active: true, groups: [{ color: " black ", sizes }],
    });
    assert.equal(await saveCatalogOperation(database, "admin", add([row("S", 3), row(" m ", 99)])), false);
    assert.equal(query("SELECT * FROM product_variants").length, 6);
    execute("UPDATE product_variants SET is_active=0 WHERE size='M' AND color_name='Black'");
    assert.equal(await saveCatalogOperation(database, "admin", add([row("S", 3), row("M", 2)])), false);
    assert.equal(query("SELECT * FROM audit_logs WHERE action='variant'").length, 6);
    assert.equal(await saveCatalogOperation(database, "admin", add([row("S", 3), row("XS", 4)])), true);
    assert.deepEqual(query("SELECT stock,color_hex FROM product_variants WHERE size='XS'"), [{ stock: 4, color_hex: "#111111" }]);
    assert.equal(query("SELECT * FROM audit_logs WHERE action='variant'").length, 8);
    execute("UPDATE products SET catalog_removed_at=datetime('now')");
    assert.equal(await saveCatalogOperation(database, "admin", add([row("XXL", 1)])), false);
    assert.equal(query("SELECT * FROM product_variants").length, 8);
    for (const invalid of [
      { ...payload, id },
      { ...payload, groups: [{ color: "Blue", sizes: [row("XL", 3), row(" xl ", 5)] }] },
      { ...payload, groups: [{ color: "Blue", sizes: [row("L", -1)] }] },
      { ...payload, groups: [...groups, { color: " black ", sizes: [row("XS", 1)] }] },
      { ...payload, groups: [{ color: "Blue", sizes: [row(" ", 4)] }] },
    ]) assert.equal(catalogAdminInput.safeParse(invalid).success, false);
  } finally { sqlite.close(); }
});

test("a variant write error rolls back the product, its earlier sizes and all audit entries", async () => {
  const { database, sqlite, query } = await createDatabase();
  try {
    sqlite.exec(`CREATE TRIGGER test_size_failure BEFORE INSERT ON product_variants
      WHEN NEW.size='XL' BEGIN SELECT RAISE(ABORT, 'size fixture rejected'); END;`);
    await assert.rejects(saveCatalogOperation(database, "admin", parseCatalogInput({
      action: "product", name: "Jacket", description: "", price: 150000, active: false,
      groups: [{ color: "Black", sizes: [
        { size: "M", initialStock: 14, price: null }, { size: "XL", initialStock: 20, price: 160000 },
      ] }],
    })), /size fixture rejected/);
    for (const table of ["products", "product_variants", "audit_logs"]) {
      assert.equal(query(`SELECT * FROM ${table}`).length, 0);
    }
  } finally { sqlite.close(); }
});
