import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { GET } from "../src/app/admin/manifest.webmanifest/route";

test("the admin install entry stays in the staff workspace and declares real icon sizes", async () => {
  const response = GET();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^application\/manifest\+json/);
  const manifest = await response.json();
  assert.equal(manifest.id, "/admin");
  assert.equal(manifest.start_url, "/admin");
  assert.equal(manifest.scope, "/admin");
  assert.equal(manifest.display, "standalone");
  assert.ok(manifest.icons.some((icon: { purpose: string }) => icon.purpose === "maskable"));

  for (const size of [180, 192, 512]) {
    const icon = await readFile(new URL(`../public/admin-app/icon-${size}.png`, import.meta.url));
    assert.equal(icon.subarray(1, 4).toString("ascii"), "PNG");
    assert.equal(icon.readUInt32BE(16), size);
    assert.equal(icon.readUInt32BE(20), size);
  }
});
