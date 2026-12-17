# Phase F: COD collection and digital ownership decision

Status: Isaac approved the full-merchandise-payment rule on December 17, 2026 MYT. The local patch implements it, with owner-only collection recording. No remote migration or production change.

## Original behavior before the local patch (disposable fixtures)

- A 150,000 MMK Yangon COD order pays 10,000 MMK and records a merchandise balance of 140,000 MMK. The delivery fee is separate. Approval verifies the deposit against the bank note, marks the placement as paid/approved, and can email an Owner Code while the merchandise balance is still outstanding.
- The existing code issuer, recovery view, and redemption transaction do not require final settlement for an allocated, eligible, unclaimed garment. An expired code can be replaced and the buyer can redeem it before collection. Duplicate approval and repeated redemption are rejected. A fully paid MMQR order still gets one usable claim.
- The fulfillment screen shows an amount to collect; displaying it does not record cash received. The reported bank receipts count verified deposits, not uncollected COD balances. No actual bank transfer, customer email, hardware write, or real NFC verification was part of the tests.

## Approved policy and local implementation

**Approved:** Approve the deposit to reserve the garment, but do not issue, reissue, or permit redemption of an ownership code until the full merchandise balance is verified. Allow a zero merchandise balance (including an exact-deposit merchandise total) once that payment is verified. Delivery fees are a separate collection line and should not be mistaken for merchandise settlement. The existing owner role is the conservative first operator for recording settled cash after shipment. No other staff grants were expanded. Confirm the delivery-failure, refund and operating procedures before release.

Implementation and follow-up:

1. Add an additive audited collection ledger, one settlement per order, exact amounts for merchandise and delivery, authorized actor, timestamp and a unique receipt/idempotency reference. Existing approval flags and history must stay intact. The recording role must be granted explicitly.
2. Define failed delivery and cancellation, stock/garment return, and what happens to the deposit before enabling changes. Never infer a deposit refund or send one automatically.
3. Share the verified-settlement predicate across confirmation email, retry, Admin Owner Code recovery, buyer Wardrobe and redemption. Keep the 24-hour lifetime unless explicitly changed; issue codes when a buyer can claim. Legacy approvals need a reconciliation design, not invented collected balances.
4. Reconcile one local full MMQR, one delayed COD collection, two repeated collection attempts, a failed delivery, and a reissue. Do not mix digital ownership with NFC authenticity.
