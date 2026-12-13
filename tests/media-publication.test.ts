import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { normalizeProductImage } from "../scripts/media-normalize";
import { publishProductImage, type PublicationDependencies } from "../src/lib/admin/media-publication";
const input = { productId: "p1", stageId: "a1234567-1234-4234-8234-123456789012", alt: "Front of garment", position: 0, confirmPublic: true };
async function fixture() {
 const bytes = await sharp({ create: { width: 8, height: 8, channels: 3, background: "red" } }).png().toBuffer();
 let published = false; const calls: string[] = [];
 const deps: PublicationDependencies = {
  authorize: async () => ({ id: "admin" }), stage: async () => ({ key: "product-staging/p1/stage", state: "ready" }),
  published: async () => published, readPrivate: async () => bytes, normalize: normalizeProductImage,
  putPublic: async (_key, data) => { calls.push("put"); assert.equal((await sharp(data).metadata()).format, "webp"); },
  commit: async () => { calls.push("commit"); published = true; },
 };
 return { deps, calls };
}
test("publication fully decodes/re-encodes and repeated requests converge", async () => {
 const { deps, calls } = await fixture();
 assert.equal((await publishProductImage(input, deps)).alreadyPublished, false);
 assert.equal((await publishProductImage(input, deps)).alreadyPublished, true);
 assert.deepEqual(calls, ["put", "commit"]);
});
test("publication denies unauthorized, wrong-product, unready and invalid images before public put", async () => {
 const { deps, calls } = await fixture();
 await assert.rejects(publishProductImage(input, { ...deps, authorize: async () => { throw Error("denied"); } }));
 await assert.rejects(publishProductImage(input, { ...deps, stage: async () => ({ key: "product-staging/other/stage", state: "ready" }) }));
 await assert.rejects(publishProductImage(input, { ...deps, stage: async () => ({ key: "product-staging/p1/stage", state: "failed" }) }));
 await assert.rejects(publishProductImage(input, { ...deps, readPrivate: async () => new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0]) }));
 await assert.rejects(publishProductImage({ ...input, confirmPublic: false }, deps));
 assert.equal(calls.length, 0);
});
test("publication DB failure never reports success; retry uses deterministic public key", async () => {
 const { deps } = await fixture(); const keys: string[] = [];
 const retry = { ...deps, putPublic: async (key: string) => { keys.push(key); } };
 await assert.rejects(publishProductImage(input, { ...retry, commit: async () => { throw Error("DB unavailable"); } }));
 await publishProductImage(input, retry); assert.equal(keys[0], keys[1]);
});
