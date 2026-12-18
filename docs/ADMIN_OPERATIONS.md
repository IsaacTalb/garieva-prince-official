# Admin operations and ownership transfers

## Admin screen capability matrix

This matrix describes controls exposed by the admin UI; unconnected repository
helpers and retired routes are not counted as screen capabilities. Catalog
lists show at most 100 records. Writes in the catalog and inventory screens
require an administrator session and record an audit event. Admin role grants
and revocations additionally require a super admin.

| Screen | View | Create | Edit | Archive / hide | Safe delete |
| --- | --- | --- | --- | --- | --- |
| Dashboard | Live aggregate counts for Products, Inventory, Collections, Drops, Orders, and customers with orders; missing catalog schema warnings and workspace shortcuts | No | No | No | No |
| Categories | Name, slug, visibility | Name and slug | Name, slug, visibility | Hide or restore with visibility | No delete control |
| Collections | Name, slug, status | Create a draft or published collection; assign products | Metadata, status, product assignments | Draft or archive; archived collections are not public | No delete control |
| New Drops | Name, status, UTC opening time | Create a draft or published drop; assign products | Metadata, supported status, opening time, product assignments | Draft or archive; archived drops are not public | No delete control |
| Products | Name, slug, price, stock, visibility | Name, slug, description, price | Same fields | Hide or restore with visibility | No delete control |
| Inventory | Product, variant, stock, visibility | Variant size, color, price | Variant details and visibility; adjust product or variant stock separately | Hide or restore a variant without removing order or garment references | An unused variant only, when stock is zero and no order item, garment, restock subscription, cart, or audit row references it |
| NFC inventory | Registered garments, tag readiness, and provisioning state | No; physical item registration is not available here | No; provisioning is a hardware-dependent scaffold | No | No |
| Orders | Order, customer, payment, delivery, and challan details | No | Payment review, cancellation of an unpaid order, courier/tracking, and delivery challan | Cancellation is not an archive; it releases reserved stock | No order deletion; a delivery challan can be explicitly removed |
| Customers | Up to 100 customers with orders, name, email, and verification state | No | No | No | No |
| Payments | Up to 100 payments and links to order review | No | Approve after matching bank amount, note, and unique transaction ID; retry failed confirmation email | Cancel only while unpaid through order review | No |
| Transfers | Up to 100 transfers and their audit histories | No; customers initiate transfers | No admin edit | No | No |
| Website Settings | Current homepage cover mode and values | No separate setting record | Update the homepage cover | Switch cover mode; no record archive | No |
| Admins | Up to 100 admin accounts and roles | Grant admin or manager to a verified existing account (super admin only) | No in-place role edit | Revoke admin or manager access (super admin only) | No |
| Users | Up to 100 user records | No; users self-register | No | No | No |

Search is available on the catalog, inventory, and related record tables. The
catalog tables filter by visibility, stock, or campaign status. Search and
filters apply to the currently loaded 100-record window.
Dashboard metrics are read-only aggregates. Missing tables or required columns
are reported as unavailable instead of being presented as empty records.

## Available with this release

| Area | What admins can do |
| --- | --- |
| Dashboard | Review live store counts, schema availability notices, and shortcuts into Orders, Catalog, and Website Settings. |
| Orders | List and open orders. The master list and details still render when migration 0010 is missing. Delivery challan management requires migration 0010 and private R2. |
| Categories | View, create, edit, and hide categories. Category changes are audited. |
| Products and Inventory | Create and edit product details, pricing, visibility, and size/color variants. Adjust stock separately. Changes are audited. Stock increases from zero can queue restock notifications. |
| Collections and Drops | Create drafts, assign or remove products, and publish or unpublish. Drops show their opening time and reveal assigned product links at the scheduled UTC time. This timing controls the Drops page. Product visibility in the general shop is managed separately. |
| Admins | Super admins can grant admin or manager roles to verified existing accounts, and revoke those roles. Super admin assignments are outside this UI. |
| Customers and Users | Review existing records. |
| Payments | Open the order from the payment list, match the bank transaction, approve it, or cancel an unpaid order and release its stock. |
| Ownership Transfers | Monitor sender, recipient, garment serial, status, and audit events. Each current registered owner can transfer to another registered account using its email address. The recipient accepts, and the current owner confirms and completes the transfer. |
| NFC and Website Settings | NFC inventory and the hardware-dependent provisioning scaffold remain available. Website Settings manages the homepage cover after migration 0014. |

The public, account, and admin resale pages and resale API routes have been
retired. Existing sales, payout records, audit rows, and media are retained.
Migration `0015_retire_resale_listings.sql` withdraws listings that have no
unresolved sale or ready payout. It restores transfer eligibility and records
an audit event for the affected garments with a current owner.

## Hidden product photos and video

Open **Products → Manage → Photos & video**. Files saved privately should
preview here even when the product is hidden. If **Saved uploads not yet in
this gallery** appears, choose the colorway if needed and select
**Restore to gallery**. This links the saved original; it does not upload it
again or make it public.

When ready, make the product and the applicable sizes visible, then choose
**Publish drafts**. The private preview and public storefront copy are separate.
An unavailable preview does not mean the gallery entry was deleted. If the
upload says it was not saved, check the Worker's private R2 configuration
before retrying: `R2_PRIVATE_BUCKET_NAME`, `R2_ACCOUNT_ID`,
`R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY`. Do not use the public
storefront bucket for private drafts. Older uploads can only be restored if
the original file was saved and remains accessible.

## Before production rollout

- Check the deployed Worker's `DB` binding and its migration ledger using the
  [read-only preflight](PRODUCTION.md#d1-migration-verification-and-backup).
  The password-unavailable message means the Worker could not find
  `account_passwords` in its bound database. Check migration 0012 first.
  Once password storage exists, an email-code-only account can use
  **Forgot password?** to set its first password with a verified code.
- The GitHub production deployment workflow checks the migration ledger and
  stops if a repository migration is absent. Run reviewed migrations separately
  after backup and approval. The deployment workflow does not run migrations.
- Before retiring resale, stop accepting new resale orders for the cutover and
  reconcile any pending payment, paid, shipped, or ready-for-payout sales.
  Those records and their reservations are intentionally left for an operator.
  Review legacy public R2 media separately if it needs to be unpublished.

### Resale reconciliation

On the verified production D1 database, run this read-only query before
approving migration `0015`. Work from order references and statuses. No customer
addresses or payment proof are needed for the initial inventory.

```sql
SELECT order_number, status, payment_status, payout_status
FROM resale_sales
WHERE status IN ('pending_payment', 'paid', 'shipped')
   OR payout_status = 'ready'
ORDER BY created_at, id;
```

Stop new resale orders during cutover, reconcile any returned orders and
payouts with the responsible operator, and preserve their records. Review
migration `0016_catalog_publishing.sql` before deploying the Collections and
Drops editors. Review migration `0019_variant_visibility.sql` before deploying
variant visibility controls. If these tables were created manually, compare
their schemas before applying the migrations.

## MMQR checkout

Set the production Worker's `CHECKOUT_MMQR_URL` to the actual public HTTPS
merchant QR image (PNG, JPEG, or WebP, at most 2 MB, no redirect). Leave
checkout unavailable until the approved QR, private proof storage, and D1
migrations are ready. See [MMQR release checks](MMQR_SCREENSHOT_RELEASE.md).
Never use a personal or sample QR for production.

Customers sign in, enter delivery details, and follow the MMQR instructions.
The item total comes from current D1 prices. A full payment uses a note such
as `75K-198394`. For delivery in Yangon or Mandalay, COD requires a 10,000
MMK deposit with a unique `10K-######` note. Older pending COD orders may still
show `Deposit`; use their saved note. The remaining item balance and delivery
fee are collected on arrival. New orders require a private screenshot before
review, which the customer can upload from Checkout or My Orders.

In **Admin → Payments → Ready for review**, open the order and compare the
private proof with the actual bank amount and note. Enter the bank transaction ID, the delivery fee to collect on arrival,
and any courier or tracking details. The transaction ID can settle only one
order. Approval records the payment and sends a confirmation via Brevo
with item details, the delivery fee, remaining balance, tracking if known,
and a claim code for each allocated eligible NFC garment. Cancel only
unpaid orders. Cancellation returns reserved inventory.

If Brevo fails, the approval remains recorded. Failed claim codes are
invalidated and the order shows a retry action. A state of `sending` after an
interruption requires checking Brevo and D1 audit records before recovery.
Claim codes expire 24 hours after issue; an expired code is rejected. If one
expires before delivery, an admin must reissue it for that allocated item via
`/api/admin/ownership-claims`. Reissue marks the old code expired, and D1
enforces at most one active code per garment. The checkout confirmation retry
is for failed email attempts; it does not automatically renew codes from an
already-sent email.
Coupon controls are removed. Historical coupon rows remain available for
record retention.

## Remaining work

- Category hierarchy/description editing and product media management are not
  exposed in the dashboard. Inventory stock changes are individual; bulk
  edits/imports are not available. Customers and Users remain review-only.
- The Dashboard is a foundation status page rather than an operational metrics
  dashboard. NFC provisioning remains a hardware-dependent scaffold.
- Verify the actual merchant QR, bank reconciliation and real email
  delivery before enabling production checkout. GP verifies payment in the
  dashboard after comparing it with the bank statement. There is no direct
  bank integration, automatic payment verification, refund operation, or
  payment-proof upload in this release.
- Real tag provisioning needs the approved reader, hardware, managed key
  access, and physical QA. Live production D1, Brevo, R2, and account flows
  still need verification on the deployed Worker.

## Phase 21 record navigation checkpoint
All generic admin record sections now use server-side search over explicit displayed fields, 25-row pagination and primary-field/ID sorting. Visibility filtering is server-side for Products, Inventory and Categories. Query values are validated with Zod and bound as parameters; ordering identifiers come only from code-owned allowlists. Literal percent/underscore searches are escaped. Stable ID tie-breaking prevents ambiguous page ordering. Requested pages beyond the last page clamp to the last page. Mutation forms and page authorization are retained. The existing inline filter is explicitly labeled as applying only to the current page.

Dashboard adds all-time verified receipts (actual approved payment amounts, including only the deposit received for COD), verified paid-order count, failed confirmation-email count, unexpired pending transfers and recent audit action summaries. Receipt figures require a recorded bank transaction and review timestamp and exclude pending/cancelled orders. They do not represent gross sales, outstanding balances or delivery fees. Missing backing tables show unavailable.

No schema migrations are required for this checkpoint. Browser verification, broader field sorting, campaign/status server filters, metric date ranges and remaining roadmap criteria are still pending.
