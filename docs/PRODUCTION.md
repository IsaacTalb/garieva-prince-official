# Garieva Prince production runbook

Phase 18 verified the release locally against the tree of `main` at `c8671e9`, including the merged Phase 17 changes. Live readiness is blocked on the production checks below. On 2026-12-06, the authorized production D1 migration batch `0008`–`0019` was applied and the ledger and schema were verified. No Worker deployment, settings change, email, or payment was performed.

## Release validation

- Node.js 24.19.0 and npm 11.17.0. The project pins Node 24.19.0 and supports Node 22 or 24 for this procedure.
- `npm ci`, typecheck, all 48 tests, Next.js production build, and OpenNext 1.19.0 build passed. Lint passed with 15 warnings and zero errors.
- The production-config Wrangler 4.166.0 dry run passed. All 19 migration files applied to a fresh disposable local D1 database.
- Before the approved production migration on 2026-12-06, the D1 ledger contained only `0001_core.sql` through `0007_nfc_verification_events.sql`, while the live schema already contained later objects such as `account_passwords`, `order_delivery_documents`, and `restock_subscriptions`. The ledger and schema disagreed. After the reviewed and authorized migration batch, the ledger contains `0001`–`0019`; read-only checks confirmed ownership transfers, delivery-challan fields, homepage cover, collection/drop tables, product media, `product_variants.is_active`, and checkout/restock triggers.
- Earlier user-reported checks reached Cloudflare hosting and the production D1 binding. Signup previously failed to send its verification code. Production Brevo delivery still needs a new authorized test. The earlier Windows Wrangler preview reported `ChunkLoadError`. Use Linux for comparable OpenNext checks.

## Worker and environment

Use the `production` environment in [wrangler.toml](../wrangler.toml). It targets Worker `garieva-prince-official`. The custom `worker.ts` delegates HTTP requests to the generated OpenNext Worker and dispatches restock jobs on a five-minute cron.

| Binding | Required configuration |
| --- | --- |
| `DB` | Cloudflare D1 database `garieva-prince-prod`, matched by its ID in Wrangler and the dashboard. If the expected database already exists, use it. Create a new database only as part of an approved new environment. |
| `ASSETS` | Generated OpenNext static assets. Build before packaging the Worker. |
| `WORKER_SELF_REFERENCE` | Service binding to the production Worker. Verify the target before deployment. |
| `IMAGES` | Cloudflare Images binding in Wrangler. Check image behavior on the production route. |

Audit runtime names in **Workers & Pages → garieva-prince-official → Settings → Variables and Secrets** and in the bindings view. The local dry run verifies the checked-in declarations. Dashboard secrets, public routes, and live resource access remain unverified. Keep runtime secrets in Cloudflare. Keep the deployment API token in the operator's credential store or the protected GitHub Actions production environment.

| Names | Use |
| --- | --- |
| `NODE_ENV`, `DATABASE_URL`, `CLOUDFLARE_D1_DATABASE_NAME` | Production runtime mode, D1 adapter selector, and database label. Wrangler declares them. D1 access is through the `DB` binding. |
| `AUTH_SESSION_SECRET`, `AUTH_OTP_PEPPER` | Worker secrets. Use independent random values of at least 32 characters. Coordinate rotation because it invalidates existing sessions, outstanding codes, or signed unsubscribe links. |
| `AUTH_OTP_TTL_SECONDS` | Optional positive integer override. The OTP service defaults to 600 seconds. |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME` | Transactional API secret, verified sender, and optional sender label. OTP and claim email use these settings, as does scheduled restock email. |
| `APP_BASE_URL` | Set the canonical HTTPS storefront origin. The restock dispatcher uses it for product and unsubscribe links. |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Account identifier and scoped S3-compatible R2 credentials. Store the access key and secret key as Worker secrets. |
| `R2_PUBLIC_BUCKET_NAME`, `R2_PRIVATE_BUCKET_NAME`, `R2_PUBLIC_BASE_URL` | Separate bucket names and the public bucket's HTTPS media origin. |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | Wrangler and the protected production deployment workflow. These are operator/CI settings. |
| `ADMIN_USER_ID` | Used by legacy category and coupon helpers. Active admin routes authorize the signed-in user through D1's `admins` table. Confirm actor-scoped authorization before exposing legacy helpers. |

Auth0 and PostgreSQL entries in legacy examples do not configure the active sign-in or D1 runtime. Build in a clean checkout with no runtime-secret dotenv files. OpenNext packages dotenv inputs, and local SQLite settings can also break Worker startup.

## D1 migration verification and backup

Run the following from an authorized workstation with Cloudflare API connectivity. Check the account and the production `DB` binding first.

```sh
npx --no-install wrangler d1 execute DB --env production --remote \
  --command 'SELECT name FROM d1_migrations ORDER BY id' --json
```

Compare exact names in the response with `git ls-files 'cloudflare/migrations/*.sql'`. Repository files absent from a valid ledger are recorded as unapplied. If the ledger is absent, contains unexpected rows, or differs from the schema, stop and reconcile the database and deployment history. Wrangler 4.166.0 initializes the ledger during `d1 migrations list`, so use the SELECT for the read-only check. If SQL was applied manually, a missing ledger row alone cannot establish whether its schema changes exist.

The 2026-12-06 production preflight found a ledger/schema mismatch. After the
operator verified a current backup and reviewed the data effects, migrations
`0008`–`0019` were applied through Wrangler. The full ledger and the
Collections/Drops tables, delivery-challan fields, and variant-visibility
column were verified afterward. For future changes, do not apply a batch when
the ledger and schema disagree; reconcile the live schema and deployment
history first. Migration `0011` rebuilds and deduplicates restock subscriptions,
and migration `0015` updates retired resale records and writes audit rows.
Migration `0018` expires active claim codes past their expiry and invalidates
duplicate active codes to maintain the unique active-code constraint.

The first 11 migration files cover core tables, categories, cart, coupons, claim codes, payment approval metadata, NFC replay records, transfers, resale, delivery challans, and restock. The later account update adds the password credential table in `0012` and the product media table used by account resale in `0013`. Both are recorded in the verified production ledger. Migration `0011_restock_notifications.sql` replaces and deduplicates the subscriptions table and creates the outbox and stock triggers. Review its effect on existing records before rollout.

Before an approved change, record the active Worker version and UTC recovery point. Verify D1 Time Travel retention and record a bookmark using `wrangler d1 time-travel info DB --env production`. If your recovery plan uses SQL exports, export to restricted storage outside the checkout and verify restoration into a separate database. Exports contain application data.

```sh
npx --no-install wrangler d1 export DB --env production --remote \
  --output "$D1_BACKUP_PATH"
```

Back up R2 separately with protected copies and inventory checks for both buckets. Rehearse D1 and R2 recovery in non-production, including object-key references, access policies, and reconciliation of writes made after the recovery point.

### Account and admin recovery

If password sign-in, signup, or recovery reports that password access is
unavailable, verify `0012_account_passwords.sql` in the production migration
ledger and confirm that the production Worker's `DB` binding points to that
database. Also verify `0013_product_media.sql` for Account Resale. The admin dashboard flags missing password storage. Sign-in opens in email-code mode until the migration is available.
Email-code access requires working Brevo delivery. A password signup or reset
request detects missing password storage before sending or consuming a code.

Sign in on the canonical hostname with the intended administrator's verified
account. The session cookie is host-only. Check that this account's `users.id`
has the intended role in `admins.user_id` on the same D1 database. A signed-in
non-admin receives a 404 on protected admin pages. If the role is absent, have
an authorized operator verify the identity and approve the role assignment.
A signed-out visitor to an admin page is redirected to sign in and returns to
the dashboard after authentication.

### Admin operations and retired resale

See [Admin operations and ownership transfers](ADMIN_OPERATIONS.md) for the
current admin capabilities, rollout blockers, and handling of historical
resale records. Public marketplace and payment routes were removed. Migration
`0015_retire_resale_listings.sql` was applied as part of the 2026-12-06
cutover; preserve and reconcile any unresolved transactions before turning
off the old workflow. The checked-in CI deployment verifies the production
migration ledger before deploying.

### Homepage cover

Migration `0014_homepage_cover.sql` enables editing in **Admin → Website
Settings**. Choose Live Now, a Coming Soon countdown with a UTC launch time,
or full-height brand media. The countdown switches to Live Now at zero. Live
and media covers link to the collections page.

Use a public HTTPS URL from the approved R2 media domain or another trusted
host. The editor accepts MP4, MOV, and GIF URLs. H.264 MP4 has the broadest
video support across desktop and mobile. Add a still image for reduced-motion
visitors, paused playback, and browsers that cannot play the selected file.

### Applying migrations with GitHub Actions

PR CI replays the migration directory on fresh local D1. Every push to `main`
runs **Apply production D1 migrations**: it compares checked-in migration
filenames with the production `d1_migrations` ledger and reports pending files
without applying them. After a reviewed backup, manually dispatch the workflow
with confirmation to apply only missing migrations. It stops if the
ledger contains names absent from the checkout or if the ledger query fails.
Feature-branch pushes do not modify production D1. This workflow does not
deploy the Worker; the separate Worker deployment remains manual and checks
that no migrations are pending.

The workflow uses the GitHub `production` environment, with
`CLOUDFLARE_API_TOKEN` as a secret and `CLOUDFLARE_ACCOUNT_ID` as a variable.
Configure the token for the intended production account and D1 permissions.
If the environment requires reviewer approval, migration runs will pause
until approved. Review migration contents and data effects before merging to
`main`, and keep a current recovery plan. A manual workflow dispatch remains
available on `main` but requires the explicit confirmation input.

Running migration SQL in the dashboard without Wrangler does not update the
ledger. If the physical schema and ledger differ, reconcile both before
applying migrations. Do not repair the ledger by hand just to make the
workflow pass.

The public payment QR requires a merchant-approved private file (`CHECKOUT_MMQR_R2_KEY`) or `CHECKOUT_MMQR_URL`
Worker variable. See [checkout troubleshooting](GP_PRODUCT_CHECKOUT_REVIEW.md#checkout-diagnose-before-changing-the-storefront)
for a 503, and [MMQR checkout](ADMIN_OPERATIONS.md#mmqr-checkout) for payment
and delivery checks. The public health endpoint does not test proof uploads.

## R2, Brevo, and domain

- **R2**. Keep the private bucket's public access and custom domains disabled. Restrict its S3 credentials to the required buckets and operations. Public resale images use the configured public HTTPS origin. Delivery challans use short-lived signed redirects after order-owner or admin authorization. During an approved smoke test, verify access with the owner, another customer, and a signed-out browser.
- **Brevo**. Verify the sending domain and sender, configure DNS authentication and the Worker credentials, and check provider quotas and error telemetry. After approval, send one signup OTP to an operator-controlled mailbox and verify receipt, expiry, redemption, and sign-in. Check restock delivery separately using a controlled subscription and stock change in staging first.
- **Domain**. Confirm the canonical hostname and redirect direction, attach the custom domain to the intended Worker, and verify DNS, TLS, redirects, and the Secure host-only session cookie. Keep account, private-media, and auth traffic out of shared cache rules. A successful health response alone does not verify D1 queries, private R2 access, or Brevo delivery.
- **NFC**. Launch cryptographic verification only after an approved NTAG 424 DNA reader, secure key custody and rotation, real SDM verification, and hardware QA. Verify tag/item association and replay rejection on actual provisioned tags. The current adapter remains unverified and the provisioning UI is a scaffold.

## Approval and deployment sequence

1. **Read-only preflight.** Run the ledger SELECT above and record the exact pending files, confirm the currently active Worker version and binding targets, and verify configuration names in the dashboard. Obtain an authorized account session before running remote Wrangler checks.
2. **Approve configuration and recovery.** Confirm the launch scope and change window. Approve any required Worker secret, binding, bucket, Brevo sender/DNS, or custom-domain changes. Confirm tested backups, the rollback version, and how to reconcile intervening orders or ownership writes.
3. **Migrations on `main`.** Review migration SQL and data effects before merge. A push to `main` runs the production migration workflow; it reports unapplied files without applying them. Apply pending migrations with the confirmed manual workflow after reviewing the backup. Keep the GitHub production environment's approval rules aligned with the desired change control. Verify the ledger and expected schema before separately deploying the Worker.
4. **Approve the Worker release separately.** From the approved `main` revision, run the protected **Deploy Cloudflare Worker** workflow with its production confirmation, or use `npm run deploy` from a clean, authenticated checkout. Use one release path. These operations publish the production Worker.
5. **Approve live smoke effects separately.** Authorize the controlled Brevo OTP send, test accounts, private R2 upload, and any test order, stock change, or other production write before executing them. Verify the checklist below and stop the rollout if a launch gate fails.

### Rollback

Roll the Worker back to the recorded compatible version from Cloudflare deployments, or use `npx --no-install wrangler rollback <approved-version-id> --env production` with approval. Recheck routing, cron, and bindings after rollback. Treat schema and R2 recovery separately. A Worker rollback leaves D1 and R2 data in place. If a data restore is necessary, pause affected writes, quantify changes since the recovery point, obtain separate approval, and reconcile orders, ownership, and media after restoring.

## Launch checklist

| Area | Gate |
| --- | --- |
| AUTH | Verify live signup, password sign-in and reset, OTP consumption and compatibility sign-in, sessions, logout, and role denial. Plan for reauthentication after Phase 17 and review accounts created through the retired signup path if it was exposed. |
| DATABASE | Production ledger `0001`–`0019` and required admin/catalog schema verified on 2026-12-06. Rehearse D1 restore before launch. |
| R2 | Verify public reads and private isolation using approved test objects. **Live bucket access unverified.** |
| EMAIL | Confirm Brevo sender authentication, OTP receipt, and restock delivery. **Production email unverified.** |
| COMMERCE | Approve real product content, variants, stock, prices, and media. Catalog reads currently return image placeholders, and storefront cart and checkout are informational or empty states. Scope the launch accordingly. |
| PAYMENT | Approve public payment instructions and operator procedures. Verify the merchant QR and admin bank reconciliation against approved test payments before accepting production payments. |
| OWNERSHIP | Decide whether bearer claims permit gifts. Verify permitted claim and transfer workflows, role checks, and audit entries on approved data. |
| NFC | **Blocked on hardware, reader, key custody, SDM verification, and physical QA.** Keep verified authenticity unavailable until cleared. |
| LEGACY RESALE | Marketplace retired. Reconcile existing transactions and payouts before rollout. Ownership transfers remain available. |
| ADMIN | Verify named admin accounts, correct role assignments, least privilege, private document access, and audit review. |
| PERFORMANCE | Check the deployed Worker and real mobile/catalog traffic, asset delivery, and private cache behavior. Local builds and dry runs provide no production timings. |
| SECURITY | Verify production secrets and role assignments, aggregate abuse controls, private media isolation, session rollout, and monitoring. Confirm the canonical domain and HTTPS before sign-off. |

## Provider references

- [Cloudflare D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/)
- [Cloudflare D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)
- [Cloudflare Worker rollbacks](https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/)
- [Cloudflare Worker custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
- [Cloudflare R2 public buckets](https://developers.cloudflare.com/r2/buckets/public-buckets/)
