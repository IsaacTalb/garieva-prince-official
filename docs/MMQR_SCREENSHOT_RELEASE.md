# MMQR and payment screenshot release

New checkouts use migration 0027; screenshot replacements use migration 0029. Apply reviewed pending migrations after a production backup and before
deploying the updated Worker. The older Worker can continue writing to D1 after
the migration; existing orders retain their saved payment notes, including
older COD orders whose note is `Deposit`.

- Configure `CHECKOUT_MMQR_URL` with the approved merchant QR image. Confirm on
  the payer and merchant apps that transaction notes display correctly; this is
  manual reconciliation, not a live MMQR API integration.
- Payment screenshots use the configured **private** R2 bucket. The Worker needs
  private R2 read/write/delete credentials; do not put screenshots on the public
  asset bucket or include them in any sheet export. The server keeps the latest
  submission and archives earlier proof revisions privately. D1 stores only
  metadata. Confirm the client's proof-retention policy and private R2 lifecycle
  before production collection.
- Proof is uploaded after a signed-in customer creates a pending order. A
  submitted screenshot does not approve the order. Reviewers locate it in
  Payments → Ready for review; they still match the amount, saved payment note,
  and unique bank transaction ID. A reviewer can request an updated screenshot
  with a preset reason. The order remains pending, the notice appears in My
  Orders only, and the buyer is told not to pay again. A replacement moves the
  order back to Ready for review. Reload and check the current screenshot before
  approving; stale approval forms are rejected.
- New COD orders charge exactly a 10,000 MMK deposit and must select Yangon or
  Mandalay. A 150,000 MMK order's order number can be `150K-123456` while its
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
