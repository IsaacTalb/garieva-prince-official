import assert from "node:assert/strict";
import { test } from "node:test";
import { cartKey, readIntent, rememberIntent } from "../src/components/checkout/checkout-intent";
import { uploadPaymentProof } from "../src/components/checkout/upload-proof";

test("refresh recovers only this customer's current cart request, never their form or payment fields", () => {
  const property = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  const stored = new Map<string, string>();
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  } });
  try {
    const line = { productId: "jacket", variantId: "navy", name: "Test jacket", variant: "Navy", quantity: 1, price: 75000 };
    const intent = { id: crypto.randomUUID(), cart: cartKey([line]) };
    rememberIntent("buyer", intent);
    assert.deepEqual(readIntent("buyer", [line]), intent);
    assert.equal([...stored.values()][0], JSON.stringify({ id: intent.id, cart: '[["jacket","navy",1]]' }));
    assert.equal(readIntent("other-buyer", [line]), null);
    assert.equal(readIntent("buyer", [{ ...line, quantity: 2 }]), null);
    assert.equal(readIntent("buyer", [{ ...line, variantId: "blue" }]), null);
    rememberIntent("buyer", { ...intent, cart: cartKey([]) });
    assert.equal(readIntent("buyer", [])?.id, intent.id);
    assert.equal(readIntent("buyer", [line]), null);
    stored.forEach((_, key) => stored.set(key, "{bad-json"));
    assert.equal(readIntent("buyer", []), null);
  } finally {
    if (property) Object.defineProperty(globalThis, "sessionStorage", property);
    else Reflect.deleteProperty(globalThis, "sessionStorage");
  }
});

test("proof progress is not confirmation; a timed out replacement can retry with the same revision", async () => {
  const property = Object.getOwnPropertyDescriptor(globalThis, "XMLHttpRequest");
  const progress: number[] = [];
  const headers = new Headers();
  const file = new File(["synthetic"], "receipt.png", { type: "image/png" });
  let attempts = 0;
  class RequestDouble {
    upload = { onprogress: (() => {}) as (event: object) => void };
    status = 201;
    response = { submittedAt: "2026-12-17T01:02:03Z" };
    open(method: string, url: string) {
      assert.equal(method, "POST");
      assert.equal(url, "/api/account/orders/test-id/payment-proof");
    }
    onload() {}
    ontimeout() {}
    setRequestHeader(name: string, value: string) { headers.set(name, value); }
    send(body: File) {
      assert.equal(body, file);
      assert.equal(headers.get("content-type"), "image/png");
      assert.equal(headers.get("x-payment-proof-revision"), "2");
      this.upload.onprogress({ lengthComputable: true, loaded: 1, total: 2 });
      this.upload.onprogress({ lengthComputable: true, loaded: 2, total: 2 });
      if (++attempts === 1) this.ontimeout();
      else this.onload();
    }
  }
  Object.defineProperty(globalThis, "XMLHttpRequest", { configurable: true, value: RequestDouble });
  try {
    const upload = () => uploadPaymentProof("test-id", file, 2, percent => progress.push(percent));
    await assert.rejects(upload(), /Could not confirm/);
    assert.equal(await upload(), "2026-12-17T01:02:03Z");
    assert.deepEqual(progress, [50, 100, 50, 100]);
  } finally {
    if (property) Object.defineProperty(globalThis, "XMLHttpRequest", property);
    else Reflect.deleteProperty(globalThis, "XMLHttpRequest");
  }
});
