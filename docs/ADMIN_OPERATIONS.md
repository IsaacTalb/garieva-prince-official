# Admin operations and ownership transfers

## Available with this release

| Area | What admins can do |
| --- | --- |
| Dashboard | Open Orders, Ownership Transfers, and Website Settings from the operations summary. |
| Orders | List and open orders. The master list and details still render when migration 0010 is missing. Delivery challan management requires migration 0010 and private R2. |
| Categories | List categories and create a category with a unique slug. Creation is attributed in the audit log. |
| Products and Inventory | Create and edit product details, pricing, visibility, and size/color variants. Adjust stock separately. Changes are audited. Stock increases from zero can queue restock notifications. |
| Collections and Drops | Create drafts, assign or remove products, and publish or unpublish. Drops show their opening time and reveal assigned product links at the scheduled UTC time. This timing controls the Drops page. Product visibility in the general shop is managed separately. |
| Coupons | Create percentage or fixed-amount coupons and enable or disable them. Coupon redemption depends on the future checkout flow. |
| Admins | Super admins can grant admin or manager roles to verified existing accounts, and revoke those roles. Super admin assignments are outside this UI. |
| Customers, Users, and Payments | Review existing records. |
| Ownership Transfers | Monitor sender, recipient, garment serial, status, and audit events. Each current registered owner can transfer to another registered account using its email address. The recipient accepts, and the current owner confirms and completes the transfer. |
| NFC and Website Settings | NFC inventory and the hardware-dependent provisioning scaffold remain available. Website Settings manages the homepage cover after migration 0014. |

The public, account, and admin resale pages and resale API routes have been
retired. Existing sales, payout records, audit rows, and media are retained.
Migration `0015_retire_resale_listings.sql` withdraws listings that have no
unresolved sale or ready payout. It restores transfer eligibility and records
an audit event for the affected garments with a current owner.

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
Drops editors. If these tables were created manually, compare their schemas
before applying the migration.

## Remaining work

- Category editing and hierarchy, product media management, and checkout
  coupon redemption remain unfinished.
- Checkout, payment-proof review, and payment approval need a defined and
  tested business workflow. The read-only Payments view leaves money and
  payment status unchanged.
- Real tag provisioning needs the approved reader, hardware, managed key
  access, and physical QA. Live production D1, Brevo, R2, and account flows
  still need verification on the deployed Worker.
