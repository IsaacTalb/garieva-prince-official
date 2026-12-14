import assert from "node:assert/strict";
import { test } from "node:test";
import { homepageCoverSchema } from "../src/schemas/homepage-cover";

test("homepage cover accepts collection launch and supported hosted media", () => {
  assert.equal(homepageCoverSchema.safeParse({ mode: "live" }).success, true);
  assert.equal(homepageCoverSchema.safeParse({ mode: "countdown", launchAt: "2026-12-05T12:00:00Z" }).success, true);
  for (const extension of ["mp4", "mov", "webm", "gif", "jpg", "jpeg", "png", "webp", "avif"]) {
    assert.equal(homepageCoverSchema.safeParse({
      mode: "media",
      mediaUrl: `https://media.example.com/cover.${extension}?version=2`,
      posterUrl: "https://media.example.com/still.webp",
    }).success, true);
  }
});

test("homepage cover rejects malformed and unsafe admin settings", () => {
  for (const mediaUrl of ["broken", "http://media.example.com/cover.mp4", "https://a:b@media.example.com/cover.mp4", "https://media.example.com/cover.svg"]) {
    assert.equal(homepageCoverSchema.safeParse({ mode: "media", mediaUrl }).success, false);
  }
  assert.equal(homepageCoverSchema.safeParse({ mode: "countdown", launchAt: "2026-02-30T12:00:00Z" }).success, false);
  assert.equal(homepageCoverSchema.safeParse({ mode: "live", mediaUrl: "https://media.example.com/cover.mp4" }).success, false);
});

test("coming soon accepts named countdowns and same-origin uploaded covers only", async () => {
  const { comingSoonCommandSchema } = await import("../src/schemas/homepage-cover");
  const settings = { mode: "countdown", heading: "Coming to you soon", launchAt: "2027-01-02T06:00:00Z",
    mediaUrl: "/media/site-assets/11111111-1111-4111-a111-111111111111.webp", mediaType: "gif" };
  assert.equal(comingSoonCommandSchema.safeParse({ action: "publish", settings }).success, true);
  assert.equal(comingSoonCommandSchema.safeParse({ action: "save_draft", settings }).success, true);
  assert.equal(comingSoonCommandSchema.safeParse({ action: "publish", settings: { ...settings, mediaUrl: "https://outside.invalid/a.webp" } }).success, false);
  assert.equal(comingSoonCommandSchema.safeParse({ action: "delete" }).success, true);
  assert.equal(comingSoonCommandSchema.safeParse({ action: "unpublish" }).success, true);
});
