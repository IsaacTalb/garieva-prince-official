import assert from "node:assert/strict";
import { test } from "node:test";
import { GET as getQr } from "../src/app/api/checkout/qr/route";
import { checkoutSetup } from "../src/lib/checkout/config";
import { merchantQrSource } from "../src/lib/checkout/qr-source";
import { fetchMerchantQr, readMerchantQrFile } from "../src/lib/checkout/qr-image";

test("checkout setup distinguishes QR and proof storage failures without returning runtime values", async () => {
  const settings = ["CHECKOUT_MMQR_R2_KEY", "CHECKOUT_MMQR_URL", "R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_PUBLIC_BUCKET_NAME", "R2_PRIVATE_BUCKET_NAME"];
  const previous = new Map(settings.map(name => [name, process.env[name]]));
  try {
    for (const name of settings) delete process.env[name];
    assert.deepEqual(checkoutSetup(), { qr: "missing", proofs: false });
    const unavailable = await getQr();
    assert.equal(unavailable.status, 503);
    assert.equal(unavailable.headers.get("cache-control"), "no-store");
    assert.equal(await unavailable.text(), "Payment QR is unavailable.");

    for (const value of ["https://example.test:invalid/", "http://example.test/qr.png", "https://user:password@example.test/qr.png"]) {
      process.env.CHECKOUT_MMQR_URL = value;
      assert.deepEqual(checkoutSetup(), { qr: "invalid", proofs: false });
      assert.equal((await getQr()).status, 503);
    }

    process.env.CHECKOUT_MMQR_URL = "https://merchant.example.test/approved.png";
    assert.deepEqual(checkoutSetup(), { qr: "configured", proofs: false });
    const failed = await fetchMerchantQr(new URL(process.env.CHECKOUT_MMQR_URL), async () => new Response(null, { status: 404 }));
    assert.equal(failed.status, 502);
    assert.equal(failed.headers.get("cache-control"), "no-store");

    process.env.R2_ACCOUNT_ID = "0".repeat(32);
    process.env.R2_ACCESS_KEY_ID = "synthetic-id";
    process.env.R2_SECRET_ACCESS_KEY = "synthetic-key";
    process.env.R2_PRIVATE_BUCKET_NAME = process.env.R2_PUBLIC_BUCKET_NAME = "public-test";
    assert.deepEqual(checkoutSetup(), { qr: "configured", proofs: false });
    process.env.R2_PRIVATE_BUCKET_NAME = "private-test";
    assert.deepEqual(checkoutSetup(), { qr: "configured", proofs: true });
    delete process.env.CHECKOUT_MMQR_URL;
    assert.deepEqual(checkoutSetup(), { qr: "missing", proofs: true });
  } finally {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test("an explicitly configured private QR file never falls back to a different merchant URL", () => {
  const legacy = "https://merchant.example.test/old.png";
  assert.deepEqual(merchantQrSource({ CHECKOUT_MMQR_URL: legacy, CHECKOUT_MMQR_R2_KEY: "merchant-mmqr/GP-v2.png" }), {
    type: "private-file", key: "merchant-mmqr/GP-v2.png",
  });
  for (const key of ["proof/receipt.png", "merchant-mmqr/../receipt.png", "merchant-mmqr/qr.svg", "merchant-mmqr/a.png?x=1"]) {
    assert.equal(merchantQrSource({ CHECKOUT_MMQR_URL: legacy, CHECKOUT_MMQR_R2_KEY: key }), null);
  }
  assert.deepEqual(merchantQrSource({ CHECKOUT_MMQR_URL: legacy }), { type: "https", url: new URL(legacy) });
});

test("serves exact approved private-file bytes for scans and downloads, validating size and MIME", async () => {
  const key = "merchant-mmqr/GP-v2.png";
  const image = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAwUBAScY42YAAAAASUVORK5CYII=", "base64"));
  for (const download of [false, true]) {
    const reply = await readMerchantQrFile(key, async (objectKey) => {
      assert.equal(objectKey, key);
      return new Response(image, { headers: { "Content-Type": "image/png" } });
    }, download);
    assert.equal(reply.status, 200);
    assert.equal(reply.headers.get("content-disposition"), `${download ? "attachment" : "inline"}; filename="garieva-prince-mmqr.png"`);
    assert.equal(reply.headers.get("cache-control"), "no-store");
    assert.deepEqual(new Uint8Array(await reply.arrayBuffer()), image);
  }
  const inaccessible = await readMerchantQrFile("proof/receipt.png", async () => assert.fail("must not fetch proofs"));
  assert.equal(inaccessible.status, 502);
  for (const response of [
    new Response("missing", { status: 404 }),
    new Response(image, { headers: { "Content-Type": "image/jpeg" } }),
    new Response(image, { headers: { "Content-Type": "image/png", "Content-Length": "2000001" } }),
  ]) assert.equal((await readMerchantQrFile(key, async () => response)).status, 502);
});
