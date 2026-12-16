import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { test } from "node:test";
import { sheetsSnapshotRange, type ReportsDatabase } from "../src/lib/admin/operations-reports";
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
    return Response.json({ sheets: [tab(0, "GP Daily Receipts"), tab(171, "GP Order Tracking"), tab(100, "Client formulas")] });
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
      return Response.json({ sheets: [tab(0, "GP Daily Receipts"), tab(171, trial.title, trial.rows)] });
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
