import assert from "node:assert/strict";
import { test } from "node:test";
import { CATALOG_PAGE_SIZE, catalogPageHref, catalogPageNumber } from "../src/lib/catalog-navigation";

test("invalid and repeated catalog pages fall back to the start, while valid offsets stay safe", () => {
  for (const value of [undefined, "", "0", "-2", "2.1", "2e7", ["2", "3"], "9999999999999999999999"]) {
    assert.equal(catalogPageNumber(value), 1);
  }
  assert.equal(catalogPageNumber("2"), 2);
  assert.equal(catalogPageNumber("350"), 350);
  assert.equal(Number.isSafeInteger((catalogPageNumber("350") - 1) * CATALOG_PAGE_SIZE), true);
});

test("catalog pagination preserves search without leaking it into other query parameters", () => {
  assert.equal(catalogPageHref("", 1), "/products");
  assert.equal(catalogPageHref("", 2), "/products?page=2");
  const url = new URL(catalogPageHref("navy & white", 3), "https://shop.example");
  assert.equal(url.pathname, "/products");
  assert.equal(url.searchParams.get("search"), "navy & white");
  assert.equal(url.searchParams.get("page"), "3");
});
