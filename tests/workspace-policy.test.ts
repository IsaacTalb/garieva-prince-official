import assert from "node:assert/strict";
import { test } from "node:test";
import { permitsWorkspace, workspaceHrefs } from "../src/lib/auth/admin-policy";
import { encodeCsv, validReportDate } from "../src/lib/admin/sheets-export";

test("stock and fulfillment remain separate and cannot see payment or owner controls", () => {
  for (const role of ["stock_keeper", "fulfillment"] as const) {
    assert.equal(permitsWorkspace(role, "payment:review"), false);
    assert.equal(permitsWorkspace(role, "staff:manage"), false);
    assert.equal(permitsWorkspace(role, "reports:read"), false);
    assert.equal(permitsWorkspace(role, "stock:write"), role === "stock_keeper");
    assert.equal(permitsWorkspace(role, "fulfillment:manage"), role === "fulfillment");
    assert.equal(workspaceHrefs(role)?.includes("/admin/payments"), false);
  }
  assert.equal(permitsWorkspace("manager", "payment:review"), true);
  assert.equal(permitsWorkspace("manager", "staff:manage"), false);
  assert.equal(permitsWorkspace("owner", "staff:manage"), true);
});

test("shareable CSV escapes quotes and formula-like tracking values", () => {
  assert.equal(encodeCsv(["tracking"], [[" =A1"], ['quoted "value"'], [-100]]),
    '\uFEFF"tracking"\r\n"\' =A1"\r\n"quoted ""value"""\r\n"-100"\r\n');
  assert.equal(validReportDate("2028-02-29"), "2028-02-29");
  assert.equal(validReportDate("2026-02-29"), null);
  assert.equal(validReportDate("today"), null);
});
