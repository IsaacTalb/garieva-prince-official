# December client brief: A–J validation and release gates

Scope: local checkout based on `be1e0144c8c4b2bfd39bdc76bfd136496b07f461`.
No commit, GitHub push, Worker deployment, remote SQL, actual payments, external
Sheets writes, real email, NFC credentials or physical tag programming.

## A: baseline findings

The starting tree was clean. 137 baseline tests passed. A disposable local D1
replayed through 0029. A fresh synthetic Next.js HTTP fixture returned 200 for
Home, Shop All, an individual product, checkout, admin, NFC inventory, reports and
restricted stock room. Stock keepers and ordinary customers were denied the
relevant protected routes. The intentionally unconfigured local QR returned 503.

| Workflow | Starting state and source evidence |
| --- | --- |
| Catalog and media | `/admin/products/[id]` → authorized ProductGalleryManager / product images API → D1 + separated private/public R2. Public Home, Shop All and product detail use registered published media. Front/Back originally depended on alt-label prefixes. |
| Bag, checkout, proof, review | ProductDetail → local bag → authenticated checkout route → D1 prices, reservations and note. Private proof route enforces buyer ownership and approval uses a bank match, unique transaction, and current screenshot. Original tab refresh could lose in-flight intent. |
| Inventory and fulfillment | Authenticated role-specific workspace → stock operations / delivery challan → audited D1. Original absolute quantity edits did not detect stale values. |
| Settlement and ownership | Deposit approval and code issuer were independently gated but had no full-merchandise settlement check. The baseline could issue, replace and redeem a COD code while 140,000 MMK was outstanding. |
| Sheets | Admin Sales Reports → owner-only Sheets endpoint / opt-in Worker job → two dedicated external snapshots using sanitized D1 projections. The UI originally lacked durable retry/status history. |
| NFC passport | Batch serial registration and lookup already worked. Actual verification intentionally unavailable without the approved reader/profile, key custody and physical QA. |

The three highest-priority gaps were checkout recovery, stale stock edits and
deposit-only ownership eligibility. Dedicated garment photo roles and mobile
navigation were the biggest immediately visible improvements.

## Local changes

- **B–C:** Original GP white canvas, selected glass surfaces with accessible controls,
  direct search on narrow screens, and meaningful product price and sold-out hints.
  CMS Front/Back/Detail roles by color preserve alt text and old visible side labels.
- **D–E:** Role-specific staff tasks, scoped install and offline feedback, stale
  stock/tracking edit protection, QR preflight for new checkout, same-tab recovery
  after uncertain orders, and screenshot progress. Existing sealed proof privacy,
  manual bank reconciliation and receipt revision checks remain in place.
- **F:** Isaac chose full merchandise payment before digital ownership. Deposits
  still reserve garments; eligibility changes only after the owner records valid
  final collection. COD cash and delivery charges have a separate CSV.
- **G:** Durable owner-only Sheets status for manual/scheduled jobs and a lease to
  prevent overlap. Approved Sheet columns, sharing scope, service account and
  schedule are not assumed or enabled.
- **H–I:** Provisioning handoff, safe interruption handling and scan-proof negative
  tests. Real verification stays disabled. Registration, static URL and Owner Code
  are not authenticity evidence.

## J: release and rollback gates

1. Review app changes and run a disposable database upgrade before the review
   demo. Reconfirm the local tests below on the final candidate revision.
2. Record the active Worker version, tested backup and recovery point before
   separately approving migrations or deployment. Review 0027–0032. Do not
   change the merchant destination without verification through the owner.
3. Test the approved merchant QR and note visibility in the allowed banking
   apps, both first and replacement uploads in a private staging bucket, and
   staff reconciliation, collection and claim with a controlled test account.
4. Prefer a reviewed Worker rollback to a compatible release while leaving
   additive schema changes in place. Do not roll back to a version that allows
   early COD claims while collecting orders. If no compatible rollback exists,
   hold affected checkout/claim activity and reconcile intervening payments,
   settlements, receipts and ownership before any restore. A database restore
   is a separate production decision, not a default undo.
5. Approve the separate background Sheets enablement only after testing an
   authorized workbook and defining retention/access. Approve physical NFC only
   after loose and sewn samples pass reader and real proof tests. Never seed test
   tags, secrets, screenshots or payments into production.

## Final local evidence

- Lint, TypeScript and 166 automated tests passed. The auth regression test
  checks that Next's local loopback normalization does not reject genuine
  same-origin checkout or proof uploads and does not trust other hosts or ports.
- Fresh local Wrangler D1 migrations and a seeded SQLite upgrade from 0029
  through 0032 passed. The upgrade preserved legacy alt text and original COD
  notes while recognizing an outstanding legacy balance. Fresh Sheet status
  requires no credential or outbound connection.
- Chromium checked the storefront at 360/390/768/1440 px (narrow default,
  wider reduced motion/transparency) and the product viewer down to 320 px,
  with keyboard, emulated touch swipe, exact variants, and duplicate CMS
  side rejection. Admin Chromium checked mobile and desktop role navigation,
  inventory saving, offline/retry, tracking, install help and sign-out.
  Physical devices and standalone installation were not tested.
- A synthetic Chromium integration exercised Black Back → exact Black M in
  the bag → full MMQR placement, proof upload and bank-review approval;
  then Yangon COD → screenshot replacement → stock role denied access →
  deposit approved → code blocked before collection → owner-only collection
  recorded once → one successful ownership claim. Duplicate registration
  was rejected and an unproven tap stayed UNVERIFIED. The browser test used
  local substitutes for QR, private R2 and email. It made no real payments,
  sent no customer mail, and did not validate wallet scannability or tag keys.
- Sheets tests used a disposable workbook substitute and confirmed idempotent
  two-tab writes, stale-cell clearing, wrong-tab rejection, numeric receipts
  and inert formula strings. The real workbook mapping and schedule still
  need approval. The existing Windows preview issue was not re-tested.
