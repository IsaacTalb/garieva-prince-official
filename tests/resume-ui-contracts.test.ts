import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("dedicated admin routes retain established operations rather than invented schemas", async () => {
  for (const section of ["categories", "inventory"]) {
    const source = await readFile(`src/app/admin/${section}/page.tsx`, "utf8");
    assert.match(source, /AdminSectionPage/);
    assert.match(source, new RegExp(`section: "${section}"`));
    assert.doesNotMatch(source, /inventory_items|db\.sql/);
  }
});

test("product editor authorizes before parameterized loading and uses real mutation editor", async () => {
  const source = await readFile("src/app/admin/products/[id]/page.tsx", "utf8");
  assert.ok(source.indexOf("await requireAdminPage()") < source.indexOf("SELECT *"));
  assert.match(source, /WHERE id = \$\{id\}/);
  assert.match(source, /CatalogEditor action="product"/);
});

test("purchase controls do not fabricate variants, completion, or restock subscriptions", async () => {
  const source = await readFile("src/components/storefront/purchase-controls.tsx", "utf8");
  assert.match(source, /await onAddToCart\(variantId, quantity\)/);
  assert.match(source, /currency: 'MMK'/);
  assert.doesNotMatch(source, /Date\.now|Added!|Notify me/);
});
