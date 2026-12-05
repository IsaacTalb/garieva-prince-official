import assert from "node:assert/strict";
import { test } from "node:test";
import { COD_DEPOSIT, formatMmkReference } from "../src/lib/checkout/reference";

test("MMQR references have an amount prefix and six digits", () => {
  assert.equal(formatMmkReference(75_000, 198394), "75K-198394");
  assert.equal(formatMmkReference(195_000, 198394), "195K-198394");
  assert.equal(formatMmkReference(4_175_000, 198394), "4.175M-198394");
  assert.equal(formatMmkReference(195_000, 32), "195K-000032");
  assert.equal(formatMmkReference(4_175_000, 0), "4.175M-000000");
  assert.equal(COD_DEPOSIT, 10000);
});
