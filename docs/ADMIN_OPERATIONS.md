# Admin operations and ownership transfers

## Available with this release

| Area | What admins can do |
| --- | --- |
| Dashboard | Open Orders, Ownership Transfers, and Website Settings from the operations summary. |
| Orders | List and open orders. The master list and details still render when migration 0010 is missing. Delivery challan management requires migration 0010 and private R2. |
| Categories | List categories and create a category with a unique slug. Creation is attributed in the audit log. |
| Products and Inventory | Review products and variants and adjust their stock. Changes are audited. Stock increases from zero can queue restock notifications. |
| Customers, Users, Admins, Payments, and Coupons | Review existing records. These views do not change roles, approve payments, or issue coupons. |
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

## Remaining work

- Collections and Drops have repository scaffolding. Their tables are absent
  from the checked-in migration chain, so screens show setup status on a fresh
  installation. Full publishing and product assignment still need schema and UI.
- Product and variant creation/editing beyond stock, category editing and
  hierarchy, coupon issuance, and user/role management are unfinished.
- Checkout, payment-proof review, and payment approval need a defined and
  tested business workflow. The read-only Payments view leaves money and
  payment status unchanged.
- Real tag provisioning needs the approved reader, hardware, managed key
  access, and physical QA. Live production D1, Brevo, R2, and account flows
  still need verification on the deployed Worker.
