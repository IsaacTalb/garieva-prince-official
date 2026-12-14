import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import { cancelAdminRestockSubscription, createAdminRestockSubscription } from "../src/lib/admin/restock-admin";

type SqlValue = string | number | null;
type Fixture = {
  exec(sql: string): Array<{ values: SqlValue[][] }>;
  run(sql: string, params?: SqlValue[]): void;
  getRowsModified(): number;
  close(): void;
};
type Initialize = () => Promise<{ Database: new () => Fixture }>;

test("cancelling restock retains history and stops unsent jobs in one audited write", async () => {
  const loaded = createRequire(import.meta.url)("sql.js/dist/sql-wasm-inline.js") as Initialize | { default: Initialize };
  const SQL = await (typeof loaded === "function" ? loaded : loaded.default)();
  const sqlite = new SQL.Database();
  try {
    const migrations = "cloudflare/migrations";
    for (const filename of readdirSync(migrations).filter((name) => name.endsWith(".sql")).sort()) {
      sqlite.exec(readFileSync(join(migrations, filename), "utf8"));
    }
    sqlite.exec(`
      PRAGMA foreign_keys = ON;
      INSERT INTO users (id, email) VALUES ('fixture-admin', 'auth@example.test');
      INSERT INTO products (id, name, slug, price) VALUES ('fixture-product', 'Coat', 'fixture-coat', 1000);
      INSERT INTO restock_subscriptions (id, product_id, variant_key, email, email_key)
      VALUES ('fixture-sub','fixture-product','','buyer@example.test','buyer@example.test');
      INSERT INTO restock_notification_jobs (
        id, subscription_id, stock_event_id, product_id, email, product_name, product_slug, status
      ) VALUES
        ('pending','fixture-sub','event-1','fixture-product','buyer@example.test','Coat','fixture-coat','pending'),
        ('sending','fixture-sub','event-2','fixture-product','buyer@example.test','Coat','fixture-coat','processing'),
        ('sent','fixture-sub','event-3','fixture-product','buyer@example.test','Coat','fixture-coat','sent');
    `);

    const database: Parameters<typeof cancelAdminRestockSubscription>[0] = {
      batch: async (statements) => {
        sqlite.exec("BEGIN TRANSACTION");
        try {
          const changes = statements.map(({ query, params }) => {
            sqlite.run(query, params as SqlValue[]);
            return sqlite.getRowsModified();
          });
          sqlite.exec("COMMIT");
          return changes;
        } catch (error) {
          sqlite.exec("ROLLBACK");
          throw error;
        }
      },
    };

    const createInput = { productId: "fixture-product", variantId: null, email: " New@Example.test ", requested: true } as const;
    await assert.rejects(createAdminRestockSubscription(database, "unknown-admin", createInput), /FOREIGN KEY/);
    const created = await createAdminRestockSubscription(database, "fixture-admin", createInput);
    assert.ok(created);
    assert.equal(await createAdminRestockSubscription(database, "fixture-admin", createInput), null);
    assert.equal(await createAdminRestockSubscription(database, "fixture-admin", { ...createInput, variantId: "unknown" }), null);
    assert.deepEqual(sqlite.exec("SELECT email, user_id FROM restock_subscriptions WHERE email_key='new@example.test'")[0].values, [["new@example.test", null]]);
    assert.deepEqual(sqlite.exec("SELECT count(*) FROM restock_notification_jobs WHERE subscription_id != 'fixture-sub'")[0].values, [[0]]);
    sqlite.exec("UPDATE restock_subscriptions SET status='cancelled', user_id='fixture-admin' WHERE email_key='new@example.test'");
    assert.equal(await createAdminRestockSubscription(database, "fixture-admin", createInput), null);
    assert.deepEqual(sqlite.exec("SELECT status, user_id FROM restock_subscriptions WHERE email_key='new@example.test'")[0].values, [["cancelled", "fixture-admin"]]);
    assert.deepEqual(sqlite.exec("SELECT action, summary FROM admin_activity_log WHERE action='created'")[0].values, [["created", "Created a requested restock subscription."]]);

    await assert.rejects(cancelAdminRestockSubscription(database, "unknown-admin", "fixture-sub"), /FOREIGN KEY/);
    assert.deepEqual(sqlite.exec("SELECT status FROM restock_subscriptions WHERE id='fixture-sub'")[0].values, [["active"]]);
    assert.equal(await cancelAdminRestockSubscription(database, "fixture-admin", "fixture-sub"), true);
    assert.equal(await cancelAdminRestockSubscription(database, "fixture-admin", "fixture-sub"), false);
    assert.deepEqual(sqlite.exec("SELECT status FROM restock_subscriptions WHERE id='fixture-sub'")[0].values, [["cancelled"]]);
    assert.deepEqual(sqlite.exec("SELECT id, status FROM restock_notification_jobs ORDER BY id")[0].values, [
      ["pending", "cancelled"], ["sending", "cancelled"], ["sent", "sent"],
    ]);
    assert.deepEqual(sqlite.exec("SELECT action, entity_id, summary FROM admin_activity_log WHERE action='updated'")[0].values, [
      ["updated", "fixture-sub", "Cancelled a restock subscription."],
    ]);
  } finally {
    sqlite.close();
  }
});
