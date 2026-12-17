import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { findScanTarget, reserveTap } from "../src/lib/nfc/verification-store";
import { handleNfcVerification, unverifiedLanding } from "../src/lib/nfc/verification-http";
import { pendingNfcSdmVerifier, verifyNfcScan, type NfcVerificationDependencies } from "../src/lib/nfc/verify";

type Sql = {
  close(): void;
  exec(sql: string): { values: unknown[][] }[];
  prepare(sql: string): {
    bind(values: unknown[]): void;
    step(): boolean;
    getAsObject(): Record<string, unknown>;
    free(): void;
  };
};
const initialize = createRequire(import.meta.url)("sql.js/dist/sql-wasm-inline.js") as
  () => Promise<{ Database: new () => Sql }>;

const scan = { publicId: "public-test", sdmPayload: "test-only-opaque-payload" };
// Synthetic adapter result only. Not an SDM vector, key or implementation.
const proof = { state: "VERIFIED", productItemId: "piece", chipUid: "badge", keyVersion: 2, tapCounter: 10 } as const;

async function fixture() {
  const { Database } = await initialize();
  const sql = new Database();
  for (const file of ["0001_core", "0007_nfc_verification_events"]) {
    sql.exec(readFileSync("cloudflare/migrations/" + file + ".sql", "utf8"));
  }
  sql.exec(`INSERT INTO product_items (id, product_id, public_id, serial_number, status)
      VALUES ('piece', 'coat', 'public-test', 'serial-test', 'owned');
    INSERT INTO nfc_tags (id, product_item_id, chip_uid, key_version, provisioning_status, sdm_enabled)
      VALUES ('tag', 'piece', 'badge', 2, 'qa_passed', 1);`);
  function db(strings: TemplateStringsArray, ...values: unknown[]) {
    const statement = sql.prepare(strings.join("?"));
    try {
      statement.bind(values);
      const rows: Record<string, unknown>[] = [];
      while (statement.step()) rows.push(statement.getAsObject());
      return rows;
    } finally {
      statement.free();
    }
  }
  const deps: NfcVerificationDependencies = {
    findTarget: (id) => findScanTarget(db, id),
    verifySdm: async ({ sdmPayload }) => sdmPayload === scan.sdmPayload ? proof : { state: "INVALID" },
    recordTapCounter: (input) => reserveTap(db, input),
  };
  return { deps, sql };
}

test("synthetic proofs: one concurrent copy accepted by SQLite; stale counters never advance the journal", async (t) => {
  const { deps, sql } = await fixture();
  t.after(() => sql.close());
  const results = await Promise.all(Array.from({ length: 8 }, () => verifyNfcScan(scan, deps)));
  assert.equal(results.filter(({ state }) => state === "VERIFIED").length, 1);
  assert.equal(results.filter(({ state }) => state === "INVALID").length, 7);
  for (const tapCounter of [10, 9, 0]) {
    const stale = await verifyNfcScan(scan, { ...deps, verifySdm: async () => ({ ...proof, tapCounter }) });
    assert.equal(stale.state, "INVALID");
  }
  const fresh = await verifyNfcScan(scan, { ...deps, verifySdm: async () => ({ ...proof, tapCounter: 11 }) });
  assert.equal(fresh.state, "VERIFIED");
  assert.deepEqual(sql.exec("SELECT product_item_id,key_version,tap_counter FROM nfc_verification_events ORDER BY tap_counter")[0].values,
    [["piece", 2, 10], ["piece", 2, 11]]);
});

test("tampering, mismatched identity and invalid counters cannot record a proof", async (t) => {
  const { deps, sql } = await fixture();
  t.after(() => sql.close());
  for (const sdmPayload of ["tampered", " " + scan.sdmPayload, scan.sdmPayload + " ", "a".repeat(2049)]) {
    assert.equal((await verifyNfcScan({ ...scan, sdmPayload }, deps)).state, "INVALID");
  }
  for (const changed of [{ productItemId: "other" }, { chipUid: "other" }, { keyVersion: 1 },
    { tapCounter: -1 }, { tapCounter: 0.5 }, { tapCounter: Number.MAX_SAFE_INTEGER + 1 }]) {
    const result = await verifyNfcScan(scan, { ...deps, verifySdm: async () => ({ ...proof, ...changed }) });
    assert.equal(result.state, "INVALID");
  }
  for (const update of [
    "UPDATE nfc_tags SET sdm_enabled=0", "UPDATE nfc_tags SET chip_uid=NULL",
    "UPDATE nfc_tags SET tag_type='other'", "UPDATE product_items SET status='manufacturing'",
    "UPDATE nfc_tags SET key_version=0", "UPDATE nfc_tags SET provisioning_status='testing'",
  ]) {
    sql.exec("BEGIN; " + update);
    assert.equal((await verifyNfcScan(scan, deps)).state, "UNVERIFIED");
    sql.exec("ROLLBACK");
  }
  assert.equal(sql.exec("SELECT * FROM nfc_verification_events").length, 0);
});

test("the counter statement rechecks binding, item and tag state even after adapter validation", async (t) => {
  const { deps, sql } = await fixture();
  t.after(() => sql.close());
  for (const update of [
    "UPDATE product_items SET status='retired'", "UPDATE product_items SET public_id='other'",
    "UPDATE nfc_tags SET provisioning_status='retired'", "UPDATE nfc_tags SET key_version=3",
    "UPDATE nfc_tags SET sdm_enabled=0", "UPDATE nfc_tags SET chip_uid='other'",
  ]) {
    sql.exec("BEGIN");
    const raced = await verifyNfcScan(scan, { ...deps, verifySdm: async () => { sql.exec(update); return proof; } });
    assert.equal(raced.state, "INVALID");
    assert.equal(sql.exec("SELECT * FROM nfc_verification_events").length, 0);
    sql.exec("ROLLBACK");
  }
});

test("scan HTTP boundary is private, never reflects inputs, and a plain navigation cannot verify", async (t) => {
  const { deps, sql } = await fixture();
  t.after(() => sql.close());
  const pending = { ...deps, verifySdm: pendingNfcSdmVerifier };
  const request = (body = JSON.stringify(scan), query = "", accept = "application/json") =>
    new Request("https://example.test/nfc/verify" + query, { method: "POST", body, headers: { "content-type": "application/json", accept } });
  const cases: [Response, number, string][] = [
    [unverifiedLanding(), 200, "UNVERIFIED"],
    [await handleNfcVerification(request(), pending), 200, "UNVERIFIED"],
    [await handleNfcVerification(request("not-json"), pending), 400, "INVALID"],
    [await handleNfcVerification(request("x".repeat(16_385)), pending), 400, "INVALID"],
    [await handleNfcVerification(request(undefined, "?payload=sensitive"), pending), 400, "INVALID"],
    [await handleNfcVerification(request(JSON.stringify({ ...scan, owner: "sensitive" })), pending), 404, "INVALID"],
    [await handleNfcVerification(request(), { ...pending, verifySdm: async () => { throw new Error("sensitive"); } }), 503, "ERROR"],
  ];
  for (const update of ["UPDATE product_items SET status='retired'", "UPDATE nfc_tags SET provisioning_status='retired'"]) {
    sql.exec("BEGIN; " + update);
    cases.push([await handleNfcVerification(request(undefined, "", "text/html"), deps), 410, "RETIRED"]);
    sql.exec("ROLLBACK");
  }
  for (const [response, status, verdict] of cases) {
    assert.equal(response.status, status);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    const text = await response.text();
    assert.ok(text.includes(verdict));
    assert.doesNotMatch(text, /test-only-opaque|serial-test|public-test|badge|sensitive|<script|<img/);
  }
  assert.equal(sql.exec("SELECT * FROM nfc_verification_events").length, 0);
});
