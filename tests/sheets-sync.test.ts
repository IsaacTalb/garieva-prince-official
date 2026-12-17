import { encodeCsv } from "../src/lib/admin/sheets-export";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { refreshSheets, readSheetsStatus, RefreshBusy } from "../src/lib/admin/sheets-status";
import { placeCheckoutUsingDatabase, type CheckoutDatabase } from "../src/lib/checkout/placement";
import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { test } from "node:test";
import { ReportTooLarge, sheetsSnapshotRange, type ReportsDatabase } from "../src/lib/admin/operations-reports";
import { sheetsAccessToken, sheetsConfiguration, shouldRunDailySheetsSync, syncSheetsSnapshot, SheetsSyncError, type SheetsConfiguration } from "../src/lib/admin/sheets-sync";
import { permitsWorkspace } from "../src/lib/auth/admin-policy";

const now = Date.parse("2026-12-17T01:00:00Z");
const config: SheetsConfiguration = {
  spreadsheetId: "sheet_fixture_1234567890",
  receiptsId: 0, trackingId: 171, serviceEmail: "test-account@example-project.iam.gserviceaccount.com", privateKey: "",
};

test("configuration and daily execution both fail closed unless explicitly configured", () => {
  const env = {
    GP_SHEETS_SPREADSHEET_ID: config.spreadsheetId,
    GP_SHEETS_RECEIPTS_TAB_ID: "0", GP_SHEETS_TRACKING_TAB_ID: "171",
    GP_SHEETS_SERVICE_ACCOUNT_JSON: JSON.stringify({
      type: "service_account", client_email: config.serviceEmail, private_key: "-----BEGIN PRIVATE KEY-----\nABCD\n-----END PRIVATE KEY-----\n",
    }),
  };
  assert.equal(sheetsConfiguration({}), null);
  assert.equal(sheetsConfiguration({ ...env, GP_SHEETS_RECEIPTS_TAB_ID: "0171" }), null);
  assert.equal(sheetsConfiguration({ ...env, GP_SHEETS_SPREADSHEET_ID: "https://example.invalid" }), null);
  assert.equal(sheetsConfiguration(env)?.receiptsId, 0);
  assert.equal(shouldRunDailySheetsSync(env, now), false);
  assert.equal(shouldRunDailySheetsSync({ GP_SHEETS_DAILY_SYNC: "1" }, now - 300000), false);
  assert.equal(shouldRunDailySheetsSync({ GP_SHEETS_DAILY_SYNC: "1" }, now), true);
  assert.deepEqual(sheetsSnapshotRange(now), { from: "2026-09-19", to: "2026-12-17" });
  assert.equal(permitsWorkspace("manager", "reports:sync"), false);
  assert.equal(permitsWorkspace("admin", "reports:sync"), false);
  assert.equal(permitsWorkspace("owner", "reports:sync"), true);
});

const db: ReportsDatabase = (strings, ...params) => {
  assert.deepEqual(params.slice(0, 2), ["2026-09-19", "2026-12-17"]);
  return strings.join("?").includes("GROUP BY day")
    ? [{ day: "2026-12-17", count: 1, cod: 10000, mmqr: 0, ignored_bank_id: "private" }]
    : [{ order_number: "150K-SYNTHETIC", ordered_at: "2026-12-17 07:10:00", status: "paid", payment_status: "approved",
        total_amount: 150000, courier: '=IMAGE("https://example.invalid/never")', tracking_number: "00123", ignored_address: "private" }];
};

const tab = (sheetId: number, title: string, rowCount = 1000) => ({
  properties: { sheetId, title, sheetType: "GRID", gridProperties: { rowCount, columnCount: 26 } },
});

test("Google snapshot replaces only two approved tab ranges, keeps totals numeric and text inert", async () => {
  const writes: unknown[] = [];
  const request: typeof fetch = async (input, init) => {
    assert.match(String(input), /^https:\/\/sheets\.googleapis\.com\/v4\/spreadsheets\/sheet_fixture_1234567890/);
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer disposable-token");
    if (init?.method === "POST") {
      assert.match(String(input), /:batchUpdate$/);
      const payload = JSON.parse(String(init.body));
      writes.push(payload);
      return Response.json({ replies: [{}, {}] });
    }
    return Response.json({ spreadsheetId: config.spreadsheetId, sheets: [tab(0, "GP Daily Receipts"), tab(171, "GP Order Tracking"), tab(100, "Client formulas")] });
  };
  const deps = { request, accessToken: async () => "disposable-token" };
  assert.deepEqual(await syncSheetsSnapshot(db, config, now, deps),
    { from: "2026-09-19", to: "2026-12-17", receiptDays: 1, trackingOrders: 1 });
  await syncSheetsSnapshot(db, config, now, deps);
  assert.deepEqual(writes[0], writes[1]);
  const payload = JSON.stringify(writes[0]);
  assert.match(payload, /"sheetId":0,"startRowIndex":0,"endRowIndex":1000,"startColumnIndex":0,"endColumnIndex":5/);
  assert.match(payload, /"sheetId":171,"startRowIndex":0,"endRowIndex":1000,"startColumnIndex":0,"endColumnIndex":7/);
  assert.match(payload, /"numberValue":10000/);
  assert.match(payload, /"stringValue":"00123"/);
  assert.match(payload, /"stringValue":"=IMAGE/);
  assert.doesNotMatch(payload, /formulaValue|private|Client formulas|sheetId":100/);
});

test("wrong or undersized tab prevents any spreadsheet write", async () => {
  for (const trial of [
    { title: "Client tracking", rows: 1000, stage: "tabs" },
    { title: "GP Order Tracking", rows: 1, stage: "capacity" },
  ]) {
    let count = 0;
    const request: typeof fetch = async (_input, init) => {
      count++;
      assert.notEqual(init?.method, "POST");
      return Response.json({ spreadsheetId: config.spreadsheetId, sheets: [tab(0, "GP Daily Receipts"), tab(171, trial.title, trial.rows)] });
    };
    await assert.rejects(syncSheetsSnapshot(db, config, now, { request, accessToken: async () => "disposable-token" }),
      error => error instanceof SheetsSyncError && error.stage === trial.stage);
    assert.equal(count, 1);
  }
});

test("service account grants use only Google Sheets scope and a short signed assertion", async () => {
  const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const privateKey = keys.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const request: typeof fetch = async (input, init) => {
    assert.equal(input, "https://oauth2.googleapis.com/token");
    assert.equal(init?.redirect, "error");
    const body = init?.body as URLSearchParams;
    assert.equal(body.get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");
    const [header, claims, signature] = body.get("assertion")!.split(".");
    const message = JSON.parse(Buffer.from(claims, "base64url").toString("utf8"));
    assert.deepEqual(message, { iss: config.serviceEmail, scope: "https://www.googleapis.com/auth/spreadsheets",
      aud: input, iat: now / 1000, exp: now / 1000 + 300 });
    assert.equal(verify("RSA-SHA256", Buffer.from(`${header}.${claims}`), keys.publicKey, Buffer.from(signature, "base64url")), true);
    return Response.json({ access_token: "disposable-token" });
  };
  assert.equal(await sheetsAccessToken({ ...config, privateKey }, request, now), "disposable-token");
});

test("different workbook and swapped tab IDs never reach a write; 5,001 rows stop before authentication", async () => {
  for (const wrongBook of [true, false]) {
    let writes = 0;
    const request: typeof fetch = async (_, init) => {
      if (init?.method === "POST") writes++;
      return Response.json({
        spreadsheetId: wrongBook ? "not_approved" : config.spreadsheetId,
        sheets: [tab(wrongBook ? 0 : 171, "GP Daily Receipts"), tab(wrongBook ? 171 : 0, "GP Order Tracking")],
      });
    };
    await assert.rejects(syncSheetsSnapshot(db, config, now, { request, accessToken: async () => "test" }),
      error => error instanceof SheetsSyncError && error.stage === "tabs");
    assert.equal(writes, 0);
  }
  const crowded: ReportsDatabase = (strings, ...params) => {
    if (strings.join("").includes("GROUP BY")) return [];
    assert.equal(params[2], 5001);
    return Array.from({ length: 5001 }, () => ({}));
  };
  await assert.rejects(syncSheetsSnapshot(crowded, config, now, {
    accessToken: async () => assert.fail("Unexpected authentication"), request: async () => assert.fail("Unexpected request"),
  }), ReportTooLarge);
});

test("a failed scheduled refresh keeps the last success, checkout stays available and a shorter retry removes stale cells", async t => {
  const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
    DatabaseSync: new (path: string) => {
      exec(sql: string): void;
      prepare(sql: string): { all(...params: unknown[]): Record<string, unknown>[]; run(...params: unknown[]): { changes: number } };
      close(): void;
    };
  };
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  const database = ((strings, ...params) => sql.prepare(strings.join("?")).all(...params)) as CheckoutDatabase;
  database.batch = async statements => {
    sql.exec("BEGIN");
    try {
      const changes = statements.map(({ query, params }) => sql.prepare(query).run(...params).changes);
      sql.exec("COMMIT");
      return changes;
    } catch (error) {
      sql.exec("ROLLBACK");
      throw error;
    }
  };
  const dir = "cloudflare/migrations";
  const migration = (name: string) => sql.exec(readFileSync(dir + "/" + name, "utf8"));
  for (const name of readdirSync(dir).filter(name => name.endsWith(".sql") && name < "0031").sort()) migration(name);
  sql.exec(`
    INSERT INTO users(id,email) VALUES ('synthetic','synthetic@example.test');
    INSERT INTO products(id,name,slug,price,stock) VALUES ('p','Demo','demo',150000,2);
    INSERT INTO orders(id,order_number,customer_name,customer_email,customer_phone,total_amount,status,payment_status,created_at)
      VALUES ('a','A','Demo','private@example.test','private',150000,'paid','approved','2026-09-18 17:30:00'),
             ('b','B','Demo','private@example.test','private',75000,'paid','approved','2026-12-16 17:30:00');
    INSERT INTO checkout_orders(order_id,delivery_address,delivery_option,delivery_fee,payment_reference,payment_note,balance_due,verified_transaction)
      VALUES ('a','private','doorstep',4000,'a','private',140000,'private-cod'),
             ('b','private','doorstep',4000,'b','private',0,'private-mmqr');
    INSERT INTO payments(id,order_id,method,amount,status,reviewed_at)
      VALUES ('1','a','cod',10000,'approved','2026-09-18 17:30:00'),('2','b','mmqr',75000,'approved','2026-12-16 17:30:00');
  `);
  assert.equal(await readSheetsStatus(database, config), null);
  migration("0031_sheets_sync_status.sql");
  const before = Date.parse("2026-12-17T17:29:59Z");
  const after = before + 1000;
  assert.equal(sheetsSnapshotRange(before).to, "2026-12-17");
  assert.equal(sheetsSnapshotRange(after).to, "2026-12-18");
  const cells = new Map<string, unknown>([["0:1:5", "=SUM(C2:D2)"], ["999:0:0", "untouched"]]);
  let outage = false;
  const request: typeof fetch = async (_, init) => {
    if (init?.method !== "POST") return Response.json({ spreadsheetId: config.spreadsheetId,
      sheets: [tab(0, "GP Daily Receipts"), tab(171, "GP Order Tracking"), tab(999, "Customer formulas")] });
    if (outage) return new Response("private-provider-detail", { status: 503 });
    assert.doesNotMatch(String(init.body), /private/);
    for (const { updateCells: { range, rows, fields } } of JSON.parse(String(init.body)).requests) {
      assert.equal(fields, "userEnteredValue");
      for (let r = range.startRowIndex; r < range.endRowIndex; r++) {
        for (let c = range.startColumnIndex; c < range.endColumnIndex; c++) {
          const key = [range.sheetId, r, c].join(":");
          const value = rows[r]?.values[c]?.userEnteredValue;
          if (value) cells.set(key, value.numberValue ?? value.stringValue);
          else cells.delete(key);
        }
      }
    }
    return Response.json({ replies: [{}, {}] });
  };
  const deps = { request, accessToken: async () => "disposable" };
  assert.equal((await refreshSheets(database, config, "manual", before, deps)).recorded, true);
  assert.equal(cells.get("0:1:4"), 10000);
  assert.equal(cells.get("0:2:4"), 75000);
  assert.equal(cells.get("171:1:4"), 150000);
  const first = [...cells];
  outage = true;
  await assert.rejects(refreshSheets(database, config, "scheduled", after, deps), SheetsSyncError);
  assert.deepEqual([...cells], first);
  const failed = await readSheetsStatus(database, config);
  assert.equal(failed?.success?.trackingOrders, 2);
  assert.equal(failed?.success?.source, "manual");
  assert.equal(failed?.warning?.source, "scheduled");
  assert.match(failed?.warning?.message ?? "", /did not confirm/);
  assert.doesNotMatch(JSON.stringify(await database`SELECT * FROM sheets_sync_status`), /private|disposable|sheet_fixture/);
  const order = await placeCheckoutUsingDatabase({
    requestId: crypto.randomUUID(), name: "Test", phone: "09123456789", address: "Test Street",
    city: "yangon", township: "Kamayut", deliveryOption: "doorstep", method: "cod",
    lines: [{ productId: "p", variantId: null, quantity: 1 }],
  }, { id: "synthetic", email: "synthetic@example.test" }, database,
  { deliveryOptions: [{ id: "doorstep", label: "Doorstep", fee: 4000 }] });
  assert.equal(order?.amount, 10000);
  await database`UPDATE orders SET created_at='2027-01-01' WHERE id=${order?.id}`;
  outage = false;
  await refreshSheets(database, config, "manual", after + 1, deps);
  assert.equal(cells.get("0:1:4"), 75000);
  assert.equal(cells.get("171:1:0"), "B");
  assert.equal(cells.has("171:2:0"), false);
  assert.equal(cells.has("0:2:4"), false);
  assert.equal(cells.get("0:1:5"), "=SUM(C2:D2)");
  assert.equal(cells.get("999:0:0"), "untouched");
  const recovered = await readSheetsStatus(database, config);
  assert.equal(recovered?.warning, null);
  assert.equal(recovered?.success?.receiptDays, 1);
  assert.equal(recovered?.success?.trackingOrders, 1);
  assert.equal((await readSheetsStatus(database, { ...config, trackingId: 22 }))?.success, null);
  let release!: () => void;
  let started!: () => void;
  const proceed = new Promise<void>(resolve => { release = resolve; });
  const blocked = new Promise<void>(resolve => { started = resolve; });
  const scheduled = refreshSheets(database, config, "scheduled", after + 2, {
    ...deps, accessToken: async () => { started(); await proceed; return "test"; },
  });
  await blocked;
  await assert.rejects(refreshSheets(database, config, "manual", after + 3, deps), RefreshBusy);
  release();
  await scheduled;
});

test("Excel CSV treats spreadsheet prefixes and quoted tracking strings as text", () => {
  const csv = encodeCsv(["Tracking number"], [['=IMAGE("private.test")'], ["+1"], [" -1"], ["@run"], ["\tweb"], [10000]]);
  assert.equal(csv, `\uFEFF"Tracking number"\r\n"'=IMAGE(""private.test"")"\r\n"'+1"\r\n"' -1"\r\n"'@run"\r\n"'\tweb"\r\n"10000"\r\n`);
});
