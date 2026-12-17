# GP product editor and checkout review

## The live site is not the local review build

On December 17, GitHub `main` pointed at `be1e014`. The previous A–J work and
this follow-up are a local review candidate. A change visible locally is not
evidence that it is running on Cloudflare. The foundation checks at that
revision passed, but the Worker deployment workflow is separate from a push
or a migration-ledger check. Verify the active Worker version before comparing
screenshots or telling staff that the new UI is available. The [ledger check for
that revision](https://github.com/IsaacTalb/garieva-prince-official/actions/runs/49895667496)
reported 0027–0029 pending and skipped applying them. This is historical
evidence, not a substitute for a fresh production ledger check. The review
candidate also contains 0030–0032 from A–J.

## Checkout: diagnose before changing the storefront

The public `GET /api/checkout/qr` returned HTTP 503 with “Payment QR is
unavailable.” In the current source, that exact response is the branch for a
missing or invalid `CHECKOUT_MMQR_URL`, before the QR image is fetched. A
configured URL with an unreadable, redirected, or invalid upstream image is a
different failure. The public health check does not validate private R2 writes.

1. Have the GP owner confirm the **merchant** MMQR image and correct recipient
   independently. Do not substitute a personal, demo, or old QR. No bank login
   details or access keys should be sent in chat.
2. Put only the QR image at a direct public HTTPS image URL (PNG, JPEG, or WebP,
   at most 2 MB, no redirect). Keep payment screenshots in the separate private
   proof bucket. A public media bucket being present does not make proof
   storage functional.
3. After approval, set `CHECKOUT_MMQR_URL` for the production
   **garieva-prince-official** Worker under **Settings → Variables and Secrets**.
   Verify the approved deployment actually has the setting. Verify privately
   that the separate proof bucket and scoped credentials are configured,
   without printing their values.
4. Confirm the public QR endpoint now responds with a valid image. Use approved
   staging data to check QR scannability and recipient, exact note, proof
   upload and manual verification. A successful image response is not bank
   or proof-storage verification. Never require another payment after an
   interrupted proof upload.
5. For the updated application release, follow
   [the production runbook](PRODUCTION.md): verify the active version and
   current D1 recovery point, reconcile the ledger, then separately approve
   reviewed migrations and the Worker deployment. Verify the resulting Worker
   version and live read-only routes. Production writes, messages and any
   controlled payment test remain separate decisions.

## Staff acceptance walkthrough

Use only a disposable catalog. Create a jacket with one photo set per
color and sizes Black M (14), L (18), XL (0) and Blue M (16), L (19), XL (20).
Set a Blue XL price override and leave the other sizes on base price. Publish
the fixture, reopen the product editor to verify persisted rows, then select
Black and Blue on the storefront. Check that stock and price change with the
selected color/size, zero stock can't enter the bag, and the exact Blue XL
variant and override survive into the bag. Check both a narrow viewport and a
desktop viewport, and make sure staff without catalog rights are denied by
the API as well as the page. Do not use a real product or real stock for
this test.

On a phone, use the dashboard to reach Products, Orders and Inventory.
Review Home, Shop and the product page with GP-owned imagery and keyboard or
reduced-motion settings. Web refraction is a Liquid Glass interpretation, not
native SwiftUI. See [the A–J validation and rollback gates](DECEMBER_PHASE_A_J_VALIDATION.md)
for prerequisites such as COD settlement, Sheets isolation, and NFC hardware.

### What the local review exercised

- In Chromium at 390 px, the new product form saved Black M/L/XL at 14/18/0
  and Blue M/L/XL at 16/19/20. Three photos were uploaded through the actual
  admin route with disposable image and storage bindings. The editor then
  added S and XXL without changing old quantities and rejected a duplicate M.
  The storefront offered Notify me on Black XL and put Blue XL in the bag at
  the 160,000 MMK override. This did not touch real product stock or media.
- Role checks covered an owner catalog workflow and denied a stock keeper and
  customer access to the catalog editor and mutation API. Their existing
  authorized stock and shopping workflows remain separate.
- Checkout was tested with missing and synthetic configured settings. The
  unavailable view kept the bag and allowed a fresh check and My Orders
  recovery without starting payment. With synthetic setup, Yangon COD offered
  the 10,000 MMK deposit and selecting Other returned to full MMQR.
- Illustrations and quantities in the screenshots are fixtures. No physical
  device, real wallet, real R2 bucket, production order or bank transfer was
  used in this follow-up.
