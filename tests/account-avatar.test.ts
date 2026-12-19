import assert from "node:assert/strict";
import { test } from "node:test";
import { avatarObjectKey, avatarUrl, managedAvatarVersion } from "../src/lib/account/avatar-path";

test("managed profile photos recognize only the canonical self-service path", () => {
  const version = crypto.randomUUID();
  assert.equal(managedAvatarVersion(avatarUrl(version)), version);
  for (const value of [null, "https://example.test" + avatarUrl(version), avatarUrl(version) + "&id=another", avatarUrl("../../draft"), "/api/account/avatar"]) {
    assert.equal(managedAvatarVersion(value), null);
  }
  assert.notEqual(avatarObjectKey("alice", version), avatarObjectKey("bob", version));
  assert.equal(avatarObjectKey("../../bob", version), `account-avatars/..%2F..%2Fbob/${version}`);
});
