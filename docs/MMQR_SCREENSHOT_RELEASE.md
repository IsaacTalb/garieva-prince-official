# MMQR and payment screenshot release

New checkouts use migration 0027; screenshot replacements use migration 0029. Apply reviewed pending migrations after a production backup and before
deploying the updated Worker. The older Worker can continue writing to D1 after
the migration; existing orders retain their saved payment notes, including
older COD orders whose note is `Deposit`.

- Upload the approved GP merchant QR to the existing **private** R2 bucket under
  `merchant-mmqr/<versioned-name>.png` (JPEG/WebP also accepted, 2 MB max). Set
  `CHECKOUT_MMQR_R2_KEY` to the exact object key. You do not need a public URL.
  Alternatively an existing `CHECKOUT_MMQR_URL` still works; a selected file
  never falls back to a URL if unreadable. This is a payment destination, so do
  not upload it to the media CMS. Verify its beneficiary in a mobile wallet
  without sending a payment before enabling new orders. Confirm on
  the payer and merchant apps that transaction notes display correctly; this is
  manual reconciliation, not a live MMQR API integration. Before a new stock
  reservation, the Worker checks private storage configuration and fetches the QR
  from the selected file or directly over HTTPS (no redirect, 5-second timeout, max 2,000,000 bytes, PNG,
  JPEG or WebP). Checking headers, signatures and image endings does not verify
  that a wallet can scan it, that the beneficiary is correct, or that R2 writes
  succeed. Test those separately.
- A tab remembers one checkout request ID and cart item coordinates per signed-in
  account in session storage. The browser stores no payment instructions, proof,
  or delivery fields there. Refreshing the same checkout checks that ID against
  the buyer’s own orders. If a response was lost, retrying with the same bag
  reuses the ID. If the tab closed, storage is unavailable, or the bag changed,
  check **My Orders** before starting over. A saved order remains available even
  if a later QR or storage preflight fails. Never pay a second time just because
  proof upload timed out.
- Production checkout QR files, payment screenshots, and profile photos use
  the `GP_PRIVATE_FILES` binding to the existing private bucket. Standalone
  development without this binding can use scoped private R2 S3 credentials.
  Never put screenshots on the public asset bucket or include them in any sheet export. The server keeps the latest
  submission and archives earlier proof revisions privately. D1 stores only
  metadata. Confirm the client's proof-retention policy and private R2 lifecycle
  before production collection.
- Proof is uploaded after a signed-in customer creates a pending order. A
  submitted screenshot does not approve the order. Reviewers locate it in
  Payments → Ready for review; they still match the amount, saved payment note,
  and unique bank transaction ID. A reviewer can request an updated screenshot
  with a preset reason. The order remains pending, the notice appears in My
  Orders and on checkout resume, and the buyer is told not to pay again. A replacement moves the
  order back to Ready for review. Reload and check the current screenshot before
  approving; stale approval forms are rejected.
- New COD orders charge exactly a 10,000 MMK deposit and must select Yangon or
  Mandalay. Merchandise below the deposit is ineligible; exactly 10,000 MMK
  currently leaves no merchandise balance. A 150,000 MMK order's order number can be `150K-123456` while its
  payment note is `10K-654321`. The remaining item balance and delivery fee
  are paid on arrival. Staff must check the delivery city against the full
  address before fulfillment. Outside the two cities, full MMQR is available.
- Staff should regularly review the Awaiting screenshot queue. Do not cancel
  merely because a screenshot is absent if the bank shows money received.
  Existing reserved-stock cancellation releases inventory; no automatic
  cancellation policy is introduced here.

## Controlled checks before accepting customer orders

1. Full MMQR: check correct total and note, download the merchant QR on a phone,
   resume from My Orders, submit a private proof and reconcile the bank entry.
2. COD: test Yangon and Mandalay, then verify that an outside-city COD API request
   is rejected while full MMQR is still offered.
3. Check that unauthenticated users, other buyers, and staff without payment
   review access cannot read any screenshot. Ensure review still rejects wrong
   amounts/notes and duplicate bank transaction IDs.
4. Verify a pending legacy COD order still shows its original `Deposit` note.
   Use disposable staging data for these checks; coordinate any real bank test
   separately.
5. In staging, interrupt checkout after the reservation but before receiving
   the response. Refresh in the same tab; confirm one order, one hold and the
   original note. Interrupt proof upload at 100% before server confirmation;
   verify retry returns the recorded submission without new payment or approval.
   Repeat on returning from a mobile wallet, with offline QR and storage errors.

## If checkout shows “Payments are paused”

1. Sign in as the owner and open **Website settings → Checkout setup**. This
   read-only check lists missing or invalid settings; it never changes the
   payment destination. A public product image loading does not test private R2.
2. In **Cloudflare → Workers & Pages → garieva-prince-official → Settings →
   Variables and Secrets**, check the production runtime (not only GitHub Actions
   or local dotenv). Set `CHECKOUT_MMQR_URL` to a direct approved image as above.
   A 503 from `/api/checkout/qr` means the setting is missing or malformed.
   A 502 means the configured image could not be fetched or failed validation.
   A 200 is not proof of a valid merchant account. Never point the setting at the
   QR endpoint itself.
3. Verify `R2_PRIVATE_BUCKET_NAME`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` and
   `R2_SECRET_ACCESS_KEY` with the operator. Keep credentials secret. Confirm
   the private bucket is distinct from the public bucket and has no public
   access. Verify actual read/write/delete permission with a disposable staging
   proof. The owner panel does not perform a write.
4. After an approved release of the settings, reload the page. Buyers can
   select **Check again** without clearing the bag. For a prior payment, use
   **My Orders** and upload the original proof instead of paying again.
