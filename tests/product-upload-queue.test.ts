import assert from "node:assert/strict";
import { test } from "node:test";
import { runProductUploads, type ProductUpload } from "../src/components/admin/catalog-create-asset-queue";

test("uploads seven mixed files sequentially and only publishes the selected image and GIF drafts", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (_input: unknown, init: RequestInit) => {
    if (typeof init.body === "string") {
      const body = JSON.parse(init.body);
      assert.equal(body.action, "publish_draft");
      calls.push(`publish:${body.id}`);
      return Response.json({ success: true });
    }
    const file = init.body as File;
    calls.push(`stage:${file.name}`);
    return Response.json({ success: true }, { headers: { "x-product-image-id": file.name } });
  });
  const mimes = ["image/jpeg", "image/png", "image/webp", "image/gif", "video/webm", "video/mp4", "image/jpeg"];
  const entries: ProductUpload[] = mimes.map((type, index) => ({
    key: String(index), file: new File(["fixture"], String(index), { type }), status: "queued",
  }));
  const run = await runProductUploads("fixture", entries, true, (key, status) => { entries[Number(key)].status = status; });
  assert.deepEqual(run, { needsReview: false, failed: false, attempted: 7 });
  assert.deepEqual(calls, ["stage:0", "publish:0", "stage:1", "publish:1", "stage:2", "publish:2", "stage:3",
    "publish:3", "stage:4", "stage:5", "stage:6", "publish:6"]);
  assert(entries.every(({ status }) => status === "done"));
});

test("retry skips known successes and unconfirmed uploads", async (t) => {
  let retry = false;
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (_input: unknown, init: RequestInit) => {
    const { name } = init.body as File;
    calls.push(name);
    if (name === "0" && !retry) return Response.json({ success: false, message: "Try again" }, { status: 409 });
    if (name === "1") throw new TypeError("Lost connection");
    return Response.json({ success: true });
  });
  const entries: ProductUpload[] = ["0", "1", "2"].map((key) => ({
    key, file: new File(["fixture"], key, { type: "image/gif" }), status: "queued",
  }));
  const update: Parameters<typeof runProductUploads>[3] = (key, status) => { entries[Number(key)].status = status; };
  assert.deepEqual(await runProductUploads("fixture", entries, false, update), { needsReview: true, failed: true, attempted: 3 });
  assert.deepEqual(entries.map(({ status }) => status), ["failed", "unconfirmed", "done"]);
  retry = true;
  await runProductUploads("fixture", entries, false, update);
  assert.deepEqual(calls, ["0", "1", "2", "0"]);
  assert.deepEqual(entries.map(({ status }) => status), ["done", "unconfirmed", "done"]);
});

test("publication failure keeps the draft and does not retry its upload", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_input: unknown, init: RequestInit) => {
    calls++;
    return typeof init.body === "string"
      ? Response.json({ success: false, message: "Publication unavailable" }, { status: 503 })
      : Response.json({ success: true }, { headers: { "x-product-image-id": "new-draft" } });
  });
  const entries: ProductUpload[] = [{ key: "photo", file: new File(["fixture"], "photo.jpeg", { type: "image/jpeg" }), status: "queued" }];
  const update: Parameters<typeof runProductUploads>[3] = (_key, status, message) => {
    entries[0] = { ...entries[0], status, message };
  };
  assert.deepEqual(await runProductUploads("fixture", entries, true, update), { needsReview: true, failed: false, attempted: 1 });
  assert.equal(entries[0].status, "private");
  assert.match(entries[0].message ?? "", /Private upload complete/);
  assert.deepEqual(await runProductUploads("fixture", entries, true, update), { needsReview: true, failed: false, attempted: 0 });
  assert.equal(calls, 2);
});
