import assert from "node:assert/strict";
import { test } from "node:test";
import { stageProductImage, MAX_STAGE_BYTES, type StageDependencies } from "../src/lib/admin/media-staging";
const png = new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0]);
function request(body = png, type = "image/png", headers = {}) {
 return new Request("https://shop.test/api/admin/product-media/stage?productId=p1", { method: "POST", headers: { "content-type": type, ...headers }, body });
}
function mock() {
 const calls: string[] = [];
 const deps: StageDependencies = {
  authorize: async () => { calls.push("auth"); return { id: "admin" }; },
  reserve: async r => { calls.push("reserve"); assert.match(r.key, /^product-staging\/p1\//); return true; },
  put: async () => { calls.push("private-put"); },
  mark: async (_id, state) => { calls.push(state); },
 };
 return { deps, calls };
}
test("media staging authorizes first and never returns public or private object URLs", async () => {
 const { deps, calls } = mock();
 const response = await stageProductImage(request(), deps);
 assert.equal(response.status, 201);
 assert.deepEqual(calls, ["auth", "reserve", "private-put", "ready"]);
 const payload = await response.json(); assert.equal(payload.published, false); assert.equal(payload.url, undefined);
});
test("unauthorized, cross-origin, malformed, oversized and quota uploads never reach storage", async () => {
 const { deps, calls } = mock();
 await assert.rejects(stageProductImage(request(), { ...deps, authorize: async () => { throw new Error("denied"); } }));
 assert.equal(calls.length, 0);
 assert.equal((await stageProductImage(request(png, "image/png", { origin: "https://evil.test" }), deps)).status, 403);
 assert.equal((await stageProductImage(request(png, "image/svg+xml"), deps)).status, 400);
 assert.equal((await stageProductImage(request(new Uint8Array(20)), deps)).status, 400);
 assert.equal((await stageProductImage(request(png, "image/png", { "content-length": String(MAX_STAGE_BYTES + 1) }), deps)).status, 413);
 assert.equal((await stageProductImage(request(new Uint8Array(MAX_STAGE_BYTES + 1)), deps)).status, 413);
 assert.equal((await stageProductImage(request(), { ...deps, reserve: async () => false })).status, 409);
 assert.ok(!calls.includes("private-put"));
});
test("storage failures retain failed reconciliation state without false success", async () => {
 const { deps, calls } = mock();
 const result = await stageProductImage(request(), { ...deps, put: async () => { throw new Error("storage"); } });
 assert.equal(result.status, 503); assert.equal(calls.at(-1), "failed");
});

