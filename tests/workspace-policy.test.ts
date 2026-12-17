import assert from "node:assert/strict";
import { test } from "node:test";
import { queueKey, stockQueues, fulfillmentQueues } from "../src/lib/admin/workspace-queues";
import { permitsWorkspace, workspaceHrefs } from "../src/lib/auth/admin-policy";
import { encodeCsv, validReportDate } from "../src/lib/admin/sheets-export";

test("stock and fulfillment remain separate and cannot see payment or owner controls", () => {
  for (const role of ["stock_keeper", "fulfillment"] as const) {
    assert.equal(permitsWorkspace(role, "payment:review"), false);
    assert.equal(permitsWorkspace(role, "staff:manage"), false);
    assert.equal(permitsWorkspace(role, "reports:read"), false);
    assert.equal(permitsWorkspace(role, "reports:sync"), false);
    assert.equal(permitsWorkspace(role, "stock:write"), role === "stock_keeper");
    assert.equal(permitsWorkspace(role, "fulfillment:manage"), role === "fulfillment");
    assert.equal(workspaceHrefs(role)?.includes("/admin/payments"), false);
  }
  for (const role of ["manager", "admin"] as const) {
    assert.equal(permitsWorkspace(role, "payment:review"), true);
    assert.equal(permitsWorkspace(role, "staff:manage"), false);
    assert.equal(permitsWorkspace(role, "reports:sync"), false);
  }
  assert.equal(permitsWorkspace("owner", "staff:manage"), true);
  assert.equal(permitsWorkspace("owner", "reports:sync"), true);
});

test("restricted tabs select only their own queue and default to packing or all stock", () => {
  assert.equal(queueKey(fulfillmentQueues, "low"), "pack");
  assert.equal(queueKey(fulfillmentQueues, "shipped"), "shipped");
  assert.equal(queueKey(stockQueues, "pack"), "all");
  assert.equal(queueKey(stockQueues, "empty"), "empty");
  assert.equal(queueKey(stockQueues, ["low", "empty"]), "all");
});

test("shareable CSV escapes quotes and formula-like tracking values", () => {
  assert.equal(encodeCsv(["tracking"], [[" =A1"], ['quoted "value"'], [-100]]),
    '\uFEFF"tracking"\r\n"\' =A1"\r\n"quoted ""value"""\r\n"-100"\r\n');
  assert.equal(validReportDate("2028-02-29"), "2028-02-29");
  assert.equal(validReportDate("2026-02-29"), null);
  assert.equal(validReportDate("today"), null);
});
