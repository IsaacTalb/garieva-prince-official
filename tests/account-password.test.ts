import assert from "node:assert/strict";
import { test } from "node:test";
import { hashPassword, verifyPassword } from "../src/lib/auth/password";

test("password storage uses a random salt and rejects wrong credentials", async () => {
  const password = "correct-horse-fixture-password";
  const first = await hashPassword(password);
  const second = await hashPassword(password);
  assert.notEqual(first, second);
  assert.equal(first.includes(password), false);
  assert.equal(await verifyPassword(password, first), true);
  assert.equal(await verifyPassword("incorrect-fixture-password", first), false);
});

test("password hashing fails safely on malformed digests and unsupported lengths", async () => {
  await assert.rejects(hashPassword("short"), RangeError);
  assert.equal(await verifyPassword("some-fixture-password", "scrypt-v1$bad$bad"), false);
});
