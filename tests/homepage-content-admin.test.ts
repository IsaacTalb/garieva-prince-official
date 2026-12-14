import assert from "node:assert/strict";
import { test } from "node:test";
import { createHomepageContentSchema, homepageContentReorderSchema } from "../src/schemas/homepage-content";

test("CMS schemas reject unsafe CTA URLs and repeated reorder ids", () => {
  for (const cta_href of ["javascript:alert(1)", "//evil.example/c", "/\\evil.example", "https://user:secret@evil.example"]) {
    assert.equal(createHomepageContentSchema.safeParse({ section: "hero", cta_href }).success, false);
  }
  assert.equal(createHomepageContentSchema.safeParse({ section: "hero", cta_href: "/catalog" }).success, true);
  assert.equal(homepageContentReorderSchema.safeParse({ section: "hero", ids: ["a", "a"] }).success, false);
});
