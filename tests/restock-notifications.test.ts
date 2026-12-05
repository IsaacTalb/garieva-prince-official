import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import {
  dispatchRestockNotifications,
  type RestockDatabase,
} from "../src/lib/restock/notifications";
import {
  createRestockUnsubscribeToken,
  readRestockUnsubscribeToken,
} from "../src/lib/restock/unsubscribe-token";
import { createSubscriptionUsingDatabase } from "../src/lib/db/d1/create_restock_subscription";

type SQLiteValue = string | number | null | Uint8Array;
type SQLiteStatement = {
  bind(values: SQLiteValue[]): void;
  step(): boolean;
  getAsObject(): Record<string, SQLiteValue>;
  free(): void;
};
type SQLiteDatabase = {
  exec(query: string): void;
  prepare(query: string): SQLiteStatement;
  getRowsModified(): number;
  close(): void;
};
type SqlJsInitializer = () => Promise<{
  Database: new () => SQLiteDatabase;
}>;
type SqlJsModule = SqlJsInitializer | { default?: SqlJsInitializer };

const sqlModule = createRequire(import.meta.url)(
  "sql.js/dist/sql-wasm-inline.js",
) as SqlJsModule;
const initializeSqlJs =
  typeof sqlModule === "function" ? sqlModule : sqlModule.default;
if (!initializeSqlJs) {
  throw new TypeError("The SQL.js inline-WASM initializer is unavailable.");
}

const migrationsDirectory = path.resolve("cloudflare", "migrations");
const signingSecret = "restock-notification-test-secret-is-at-least-32-chars";

async function createDatabase(): Promise<{
  close(): void;
  database: RestockDatabase;
  execute(query: string, ...params: SQLiteValue[]): Record<string, SQLiteValue>[];
}> {
  const SQL = await initializeSqlJs!();
  const db = new SQL.Database();
  const migrations = (await readdir(migrationsDirectory))
    .filter((name) => /^\d+.*\.sql$/.test(name))
    .sort();
  for (const migration of migrations) {
    db.exec(await readFile(path.join(migrationsDirectory, migration), "utf8"));
  }

  function execute(
    query: string,
    ...params: SQLiteValue[]
  ): Record<string, SQLiteValue>[] {
    const statement = db.prepare(query);
    statement.bind(params);
    const rows: Record<string, SQLiteValue>[] = [];
    try {
      while (statement.step()) rows.push(statement.getAsObject());
    } finally {
      statement.free();
    }
    return rows;
  }

  const database = (async (
    strings: TemplateStringsArray,
    ...values: unknown[]
  ) => {
    const query = strings.reduce(
      (text, part, index) => text + (index ? "?" : "") + part,
      "",
    );
    return execute(query, ...values.map((value) => value as SQLiteValue));
  }) as RestockDatabase;
  database.batch = async (statements) => {
    db.exec("BEGIN");
    try {
      const results = statements.map(({ query, params }) => {
        execute(query, ...params.map((value) => value as SQLiteValue));
        return db.getRowsModified();
      });
      db.exec("COMMIT");
      return results;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  };

  return { close: () => db.close(), database, execute };
}

function addProduct(
  execute: (query: string, ...params: SQLiteValue[]) => Record<string, SQLiteValue>[],
  id: string,
  name = "Test piece",
) {
  execute(
    "INSERT INTO products (id, name, slug, price, stock) VALUES (?, ?, ?, ?, 0)",
    id,
    name,
    id,
    100,
  );
}

function addSubscription(
  execute: (query: string, ...params: SQLiteValue[]) => Record<string, SQLiteValue>[],
  {
    id,
    productId,
    variantId = null,
    email = "owner@example.test",
  }: {
    id: string;
    productId: string;
    variantId?: string | null;
    email?: string;
  },
) {
  execute(
    `INSERT INTO restock_subscriptions
      (id, product_id, variant_id, variant_key, email, email_key)
      VALUES (?, ?, ?, ?, ?, ?)`,
    id,
    productId,
    variantId,
    variantId ?? "",
    email,
    email.toLowerCase(),
  );
}

test("restock migration scopes subscriptions and queues stock transitions", async () => {
  const { close, execute } = await createDatabase();
  try {
    addProduct(execute, "product-1");
    addProduct(execute, "product-2");
    addProduct(execute, "product-3");
    execute(
      `INSERT INTO product_variants
        (id, product_id, size, color_name, stock)
        VALUES (?, ?, ?, ?, 0)`,
      "variant-3",
      "product-3",
      "L",
      "Black",
    );
    addSubscription(execute, { id: "sub-1", productId: "product-1" });
    addSubscription(execute, { id: "sub-2", productId: "product-2" });
    addSubscription(execute, {
      id: "sub-3",
      productId: "product-3",
      variantId: "variant-3",
    });

    assert.throws(() =>
      addSubscription(execute, { id: "duplicate", productId: "product-1" }),
    );

    execute("UPDATE products SET stock = 3 WHERE id = ?", "product-1");
    execute("UPDATE products SET stock = 5 WHERE id = ?", "product-1");
    execute("UPDATE product_variants SET stock = 4 WHERE id = ?", "variant-3");

    addProduct(execute, "product-4");
    execute(
      `INSERT INTO product_variants (id, product_id, size, stock, is_active)
       VALUES (?, ?, ?, 0, 0)`,
      "variant-4",
      "product-4",
      "S",
    );
    addSubscription(execute, { id: "sub-4", productId: "product-4", variantId: "variant-4" });
    execute("UPDATE product_variants SET stock = 4 WHERE id = ?", "variant-4");

    const jobs = execute(
      `SELECT product_id, variant_label FROM restock_notification_jobs
       ORDER BY product_id`,
    );
    assert.equal(jobs.length, 2);
    assert.equal(jobs[0].product_id, "product-1");
    assert.equal(jobs[1].variant_label, "Black / Size L");
  } finally {
    close();
  }
});

test("archived variants reject new restock subscriptions and do not enqueue notifications", async () => {
  const { close, database, execute } = await createDatabase();
  try {
    addProduct(execute, "product-archived");
    execute(
      `INSERT INTO product_variants (id, product_id, size, stock, is_active)
       VALUES (?, ?, ?, 0, 0)`,
      "variant-archived",
      "product-archived",
      "M",
    );
    assert.equal(await createSubscriptionUsingDatabase(database, {
      productId: "product-archived",
      variantId: "variant-archived",
      email: "archived@example.test",
    }), null);
    execute(
      `INSERT INTO restock_subscriptions (id,product_id,variant_id,variant_key,email,email_key)
       VALUES (?,?,?,?,?,?)`,
      "sub-archived", "product-archived", "variant-archived", "variant-archived",
      "archived@example.test", "archived@example.test",
    );
    execute("UPDATE product_variants SET stock = 2 WHERE id = ?", "variant-archived");
    const jobs = execute("SELECT id FROM restock_notification_jobs WHERE variant_id='variant-archived'");
    assert.equal(jobs.length, 0);

    addProduct(execute, "product-queued");
    execute(
      `INSERT INTO product_variants (id,product_id,size,stock) VALUES (?,?,?,0)`,
      "variant-queued", "product-queued", "L",
    );
    addSubscription(execute, { id: "sub-queued", productId: "product-queued", variantId: "variant-queued" });
    execute("UPDATE product_variants SET stock=1 WHERE id='variant-queued'");
    execute("UPDATE product_variants SET is_active=0 WHERE id='variant-queued'");
    assert.equal(
      execute("SELECT status FROM restock_notification_jobs WHERE variant_id='variant-queued'")[0].status,
      "cancelled",
    );
  } finally {
    close();
  }
});

test("restock delivery retries failures, then sends once and signs unsubscribe links", async () => {
  const { close, database, execute } = await createDatabase();
  try {
    addProduct(execute, "product-1", "Test coat");
    addSubscription(execute, { id: "sub-1", productId: "product-1" });
    execute("UPDATE products SET stock = 1 WHERE id = ?", "product-1");

    let deliveryAttempts = 0;
    const options = {
      createUnsubscribeToken: (subscriptionId: string) =>
        createRestockUnsubscribeToken(subscriptionId, signingSecret),
      sendEmail: async () => {
        deliveryAttempts += 1;
        if (deliveryAttempts === 1) throw new Error("temporary provider error");
      },
    };

    const first = await dispatchRestockNotifications(database, options);
    assert.deepEqual(first, { claimed: 1, sent: 0, failed: 1, cancelled: 0 });
    assert.equal(
      execute("SELECT attempt_count FROM restock_notification_jobs")[0]
        .attempt_count,
      1,
    );
    assert.equal(
      (await dispatchRestockNotifications(database, options)).claimed,
      0,
    );

    execute(
      "UPDATE restock_notification_jobs SET next_attempt_at = datetime('now', '-1 minute')",
    );
    const second = await dispatchRestockNotifications(database, options);
    assert.deepEqual(second, { claimed: 1, sent: 1, failed: 0, cancelled: 0 });
    assert.equal(
      execute("SELECT status FROM restock_subscriptions")[0].status,
      "notified",
    );
    assert.equal(
      (await dispatchRestockNotifications(database, options)).claimed,
      0,
    );
    assert.equal(deliveryAttempts, 2);

    const token = await createRestockUnsubscribeToken("sub-1", signingSecret);
    assert.equal(
      await readRestockUnsubscribeToken(token, signingSecret),
      "sub-1",
    );
    assert.equal(
      await readRestockUnsubscribeToken(`${token.slice(0, -1)}0`, signingSecret),
      null,
    );
  } finally {
    close();
  }
});
