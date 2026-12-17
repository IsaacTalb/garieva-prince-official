# 🚀 GARIEVA PRINCE — PRODUCTION DEPLOYMENT SUMMARY

**Project**: Garieva Prince Official  
**GitHub**: https://github.com/IsaacTalb/garieva-prince-official  
**Repository Owner**: Isaac Talb (<thaungahlaybaw@gmail.com>)  
**Last Updated**: 2026-11-29

---

> **Historical summary.** Do not use the old phase counts below to infer current
> launch readiness. See the [December release checklist](CLIENT_MEETING_RELEASE.md)
> and [A–J validation notes](DECEMBER_PHASE_A_J_VALIDATION.md) for the current local pass.

## November baseline: Phase 18 local release checks passed

### Phases Implemented: **1-9, 11-17**

| Phase | Name | Status | Description |
|-------|------|--------|-------------|
| 1 | Repository Reconciliation | ✅ Complete | Transitional infrastructure removed, migration direction documented |
| 2 | Cloudflare Worker + D1 Foundation | ✅ Complete | D1 client layer, migrations, R2 bindings configured |
| 3 | Custom Brevo OTP Authentication | ✅ Complete | Passwordless auth with email verification via Brevo |
| 4 | Migrate to D1 | ✅ Complete | All 19 D1 repositories functional, PostgreSQL removed |
| 5 | Cloudflare R2 Media | ✅ Complete | Public/private storage separation implemented |
| 6 | Commerce Features | ✅ Complete | Categories, cart, coupons fully functional |
| 7 | Manual Payment + Claim Codes | ✅ Complete | Payment approval workflow, claim code generation |
| 8 | Account / Wardrobe / Profile | ✅ Complete | Authenticated wardrobe, orders, profile, and visibility settings |
| 9 | NFC Digital Passport Foundation | ✅ Complete | Public garment passport, verification boundary, replay-counter storage, admin inventory |
| 10 | NFC Admin Provisioning | 🚧 Scaffold | Item selection, checklist, explicit disconnected-reader adapter; hardware/SDM work pending |
| 11 | Ownership Claim | ✅ Implemented | Authenticated code claim, atomic D1 ownership assignment, audit event, public owner visibility |
| 12 | Ownership Transfer | ✅ Implemented locally | Existing-account recipient acceptance, sender confirmation, atomic ownership swap, expiry and audit |
| 13 | Resale Marketplace | ✅ Implemented locally | Listings/photos, manual payment verification, delivery transfer, 5% fee, payout tracking |
| 14 | Delivery Challan | ✅ Implemented locally | Admin upload/replace/remove, private R2, authorized customer access, audit history |
| 15 | Restock Notifications | ✅ Implemented locally | Guest/account subscriptions, zero-to-positive stock triggers, retryable email outbox, signed unsubscribe links |
| 16 | Performance | Implemented locally | Streamed route content, client-side catalog search, and fewer database round trips |
| 17 | Security hardening | Implemented locally | OTP and session hardening, browser request checks, NFC admin authorization, and claim issuance auditing |

The [Phase 18 runbook](PRODUCTION.md) records the release checks and approval
gates. Production migration status is unverified. The local workspace lacks
Cloudflare authentication and cannot reach the Cloudflare API. All 11 repository
migrations replayed successfully against disposable local D1.

Phase 9 does not implement NTAG 424 DNA cryptography. Tag verification remains
`UNVERIFIED` until the physical-tag verifier and managed key infrastructure are
available. Product-to-drop association is not present in the current D1 schema.
Phase 10 does not read or write tags or update provisioning status. Physical
reader integration, managed key operations, SDM provisioning, and hardware QA
remain pending hardware selection and security review.
Phase 11 requires a provisioned, UID-linked NFC tag and an approved order
allocation. Claim codes are random, pepper-hashed, expire after 24 hours, and
are emailed to the approved order's customer. No claim has been completed
against production data during validation.

The user-reported domain checks passed for Cloudflare hosting, OpenNext
response, root-domain redirect, and the `garieva-prince-prod` D1 binding.
Account creation previously returned “Failed to send verification code.” OTP
delivery has not been independently re-tested since that report. Current production release and migration status remain unverified.
Phase 12 transfers require
the recipient to have an existing account; requests expire after seven days.
The item status and NFC association remain unchanged during transfer.
Phase 13 resale uses manual
GP payment verification, separately arranged shipping, a 24-hour unpaid
reservation, and seller-uploaded R2 photos. Production payment instructions
must be supplied to customers through GP support.
Phase 14 delivery challans
are stored privately in R2; customer downloads are authorized against the
current account's order and use short-lived signed URLs.
Phase 15 restock emails
require the Worker cron trigger, Brevo sender configuration, and migration
`0011_restock_notifications.sql`; the migration and scheduled dispatcher are
covered by local tests only.

Phase 15 validation on Windows reported a successful OpenNext build and
production-config dry run. Windows Wrangler preview returned `ChunkLoadError`
with OpenNext 1.19.0 and Next.js 16.2.10.

## Phase 10 and account follow-up

The [NFC hardware handoff](../src/lib/nfc/README.md) lists the prerequisites.
The checked-in adapter still returns `NOT_CONNECTED` and cannot issue a
hardware, QA, or authenticity result.

The account profile editor accepts an initially blank display name for
existing OTP-created accounts. Saving still requires a valid display name.
The GP account screen offers password sign-in, email-verified signup,
password recovery, and an email-code path for existing accounts. Existing
users can use recovery to set their first password. Recovery revokes existing
sessions.

Account Resale depended on a `product_media` table absent from the migration
chain. The new `0013_product_media.sql` adds the expected schema. Review it and
`0012_account_passwords.sql` through the production runbook before applying
either migration to production. Live OTP delivery,
production account behavior, and aggregate abuse controls still require
operator verification. Requests to the reported live account pages were
blocked by the cloud proxy before the storefront responded.

On Node 24, typecheck, 50 tests, the Next.js production build, and the OpenNext
build passed. Lint reported 15 warnings and zero errors. Standalone Next.js
with disposable SQLite and Linux Worker preview with disposable D1 verified
all six account routes, profile edits, signup, sign-in, recovery, and OTP
replay rejection. Chromium verified the account form navigation and fields.
These tests used seeded challenges and did not send email.

## Phase 16 performance audit

| Routes | Findings and changes |
| --- | --- |
| Homepage and catalog | The catalog query blocked the hero and search UI. The page shells now render independently of the product list, which has a scoped loading state. Catalog search uses a progressively enhanced GET form and retains the document during client navigation. |
| Product detail | One indexed product/variant lookup replaces two sequential reads. Stock stays fresh, and session lookup runs only when a restock subscription is possible. The in-stock, variant-free availability message has no client form to hydrate. The lead image, when present, loads eagerly. |
| Collections, drops, archive, cart, checkout, and ownership overview | The production build prerenders these routes. In this checkout they render informational or empty states without a database fetch or client data waterfall. The audit did not exercise a populated cart or payment flow. |
| Account, wardrobe, orders, and admin | An active session lookup replaces the separate validation and session-ID reads. Duplicate admin layout and page role checks share a request-scoped result, retaining the checks at both boundaries. Wardrobe and order history can stream after authorization. |
| Passport and ownership claim | The passport uses a separate history lookup after resolving the piece. Ownership privacy controls are evaluated at read time. Private claim routes retain their authorization and redirect behavior. |
| Public and account resale | The public marketplace policy can render while listings load. Account resale performs the expiry batch once, then reads listings and sales in parallel. Listing reads still reflect reservation expiry. |

Phase 16 adds no shared response cache. Public R2 media already uses immutable
caching, and private media keeps its existing access controls. Catalog image
reads on this branch return placeholders, and resale images still use direct R2
URLs. Responsive image sizing was not measured with production media. Initial
script references on the sampled homepage and product-detail HTML were
unchanged at about 192 KiB gzip. The local measurements do not establish
production Core Web Vitals.

Local validation: `npm ci`, typecheck, all 45 tests, the Next.js production
build, the OpenNext build, and the Wrangler production-config dry run passed.
Lint reported 15 warnings and zero errors. A seeded SQLite HTTP smoke test
covered public routes, ordered product variants, guest and signed-in restock
views, account redirects and private response headers, and admin rejection of
missing, non-admin, expired, and revoked sessions. Chromium verified catalog
search, product navigation, and restock option switching.

Linux Wrangler preview passed HTTP smoke checks for the homepage, catalog,
product detail (including an unknown slug), resale, and health against seeded
local D1. The first attempt loaded SQLite settings from `.env.local` and failed
to instantiate SQL.js WASM. The successful retry built without that local file,
then ran Wrangler with `CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV=false` and a
disposable local D1 database. The original file was restored. Windows preview,
production credentials, and the Worker cron were outside the Linux smoke test.

---

## Phase 17 security review

| Severity | Affected code | Exposure and action |
| --- | --- | --- |
| High | Former `src/app/api/auth/create-account/route.ts` | An unauthenticated caller could register an unclaimed email and get a session without mailbox verification. Removed the unused endpoint. The active signup flow consumes a valid OTP before creating or marking an account verified. Existing accounts created before this fix require an operator review if this route was exposed. |
| High | `src/lib/auth/otp-challenge.ts`, `src/lib/auth/otp.ts`, and the sign-in and sign-up routes | Verification checked the code and attempt limit separately from updating the row, allowing concurrent requests to outrun the attempt limit or redeem the same valid code more than once. Comparing ISO timestamps as text also extended expiry. Verification now uses a single guarded write with SQLite date arithmetic. A shared per-address issuance cooldown limits repeatedly replacing challenges and triggering provider sends. |
| High | `src/lib/auth/session.ts` and the verification/logout routes | A read-only leak of an active D1 session row could expose a value accepted directly as the cookie. The generator also had only 48 random bits. Cookies now carry a versioned 256-bit bearer, and D1 stores a separate digest. The production cookie is Secure, HttpOnly, SameSite=Lax, and host-only. Existing sessions require OTP sign-in again. |
| Medium | `src/middleware.ts` and browser-facing API routes | SameSite cookies alone do not isolate sibling origins. An untrusted sibling origin could submit a browser form to cookie-authenticated handlers such as logout or a multipart upload. The API guard rejects mismatched browser origins for writes, including sibling origins, while handlers retain their own authorization checks. |
| Medium | `src/app/admin/nfc/page.tsx` and `src/app/admin/nfc/provision/page.tsx` | An admin whose role changed could navigate through a previously loaded admin layout without a fresh page-level check before inventory was read. Both pages now verify the admin role before querying NFC data. |
| Medium | `src/app/api/payments/approve/route.ts` | The legacy admin write path accepted pending orders without checking payment proof, but its query also used obsolete columns and a SQLite-only transaction. It did not work on current D1. The endpoint now rejects approval writes explicitly. Re-enabling storefront approval requires an agreed proof and settlement workflow. Resale approval is a separate route. |
| Low | Former public OTP status handlers in sign-in/sign-up | An unauthenticated caller could observe challenge activity and attempt counts for another email address. The unused status handlers were removed. |
| Low | `src/lib/email/brevo.ts` and `src/app/api/admin/ownership-claims/route.ts` | Raw email-provider error bodies could reach application logs, and claim issuance had no actor-attributed audit event. Provider failures now report status without the response body. Issuance and its audit record are written together without storing plaintext claim material in the audit. |

The review traced order and challan reads to customer ownership or an admin
check. Authorized document redirects are private and short-lived. The
storefront has no active payment-proof submission or retrieval path in this
checkout. Resale uses server-side listing price and fee calculation, checks
current ownership and participant roles, and audits settlement and payout
transitions. Transfer and claim operations use conditional D1 writes and audit
records. React text rendering, URL scheme checks, email HTML escaping, and
file-type checks were reviewed. The NFC verifier rejects stale counters in its
verification path and stays unverified with the pending hardware adapter.

### Remaining decisions and rollout checks

- **Medium, provider controls.** Distinct recipient addresses can still generate
  work across OTP issuance. Set aggregate Cloudflare and Brevo limits, review
  alerting and provider quotas, and decide whether guest restock subscriptions
  require address confirmation.
- **Medium, claim recipient policy.** Claim codes are one-time bearer secrets.
  Anyone who obtains an active code can redeem it from an authenticated
  account. Decide whether redemption must match the order customer or permit
  gifts before changing this behavior.
- **Provider validation.** Verify private R2 bucket exposure, live Brevo
  delivery, production auth and migrations, and physical NFC proof/key
  handling. Review any preexisting account created through the removed path
  before trusting historical verification or admin assignments.

Local validation passed for `npm ci`, typecheck, all 48 tests, the Next.js
production build, and the OpenNext build. Lint reported 15 warnings and zero
errors. Seeded Next.js HTTP checks covered OTP expiry and replay, the retired
account endpoint, digest rejection, logout, cross-origin writes, NFC admin
authorization, challan denial, the disabled approval write, and claim
issuance auditing. Linux Worker preview with disposable D1 data also accepted
exactly one concurrent verification and rejected the foreign-origin request.
Live email and R2 delivery were outside these local checks.

Phase 17 does not require a schema migration. No production deployment, remote
security test, or production migration was performed.

---

## 📊 Repository Statistics

### D1 Repositories: **19 Total**

- `users.ts` - User accounts and auth sessions
- `products.ts` - Product catalog CRUD
- `variants.ts` - Variant management with colors/prices
- `collections.ts` - Collections system
- `drops.ts` - Drops timeline
- `orders.ts` - Order management
- `payments.ts` - Payment processing
- `nfc_tags.ts` - NFC authentication for garments
- `ownership.ts` - Ownership lifecycle and transfers
- `admin.ts` - Admin authorization
- `catalog.ts` - Catalog queries
- `categories.ts` - Categories hierarchy (Phase 6)
- `cart.ts` - Cart session storage (Phase 6)
- `coupons.ts` - Coupons system (Phase 6)
- `restock_subscriptions.ts` - Restock alerts
- `product_media.ts` - Media CRUD + R2 integration
- `ownership_claim_codes.ts` - Claim code management (Phase 7)
- `client.ts` - D1 client abstraction

### Schema Migrations: **13 Files**

- `0001_core.sql` - Core schema (users, products, NFC, ownerships)
- `0002_categories.sql` - Categories hierarchy
- `0003_cart_items.sql` - Cart items table
- `0004_coupons.sql` - Coupons system with sample data
- `0005_ownership_claim_codes.sql` - Claim codes table (Phase 7)
- `0006_payment_approvals.sql` - Payment approvals tracking (Phase 7)
- `0007_nfc_verification_events.sql` - Public wardrobe consent and replay counters (Phase 9)
- `0008_ownership_transfers.sql` - Ownership transfer lifecycle and active-transfer constraints (Phase 12)
- `0009_resale_marketplace.sql` - Listings, photos, payment reservations, sale lifecycle, and payouts (Phase 13)
- `0010_delivery_challan.sql` - Delivery document lifecycle, replacement history, and one-active-document constraint (Phase 14)
- `0011_restock_notifications.sql` - Product/variant subscriptions, stock-transition outbox, and retryable notification jobs (Phase 15)
- `0012_account_passwords.sql` - Salted password digests and per-account attempt limits
- `0013_product_media.sql` - Product media references required by account resale

### Authentication: **Custom D1-backed Sessions**

- Passwordless OTP authentication via Brevo email
- Session tokens stored as opaque hashes in D1.sessions
- HttpOnly cookies for secure session management
- OTP per-address cooldown and guarded attempt limits are enforced in D1

---

## 🔧 Technology Stack

### Frontend/Application
- Next.js 16.2.10 (App Router)
- React 19.2.4
- TypeScript 5.x
- Tailwind CSS 4

### Infrastructure (Production Target)
- Cloudflare Workers + D1 Database
- Cloudflare R2 for media storage
- Brevo for transactional email

### Local Development
- SQLite with sql.js
- File-based database (dev.db)
- No Cloudflare bindings required

---

## Cloudflare Worker configuration

The custom `worker.ts` forwards HTTP requests to the generated OpenNext
handler and runs restock notification dispatch from the Wrangler cron trigger.
`wrangler.toml` defines the development and production D1 bindings. See
[Cloudflare setup](CLOUDFLARE.md) and the [deployment checklist](DEPLOYMENT_CHECKLIST.md)
for configuration and rollout details. Local SQLite settings belong in the local
Next.js workflow. Use Cloudflare bindings and Worker secrets for the deployment.

---

## ⚠️ CRITICAL: Brevo Email Service Setup (REQUIRED)

**Before deploying**, you MUST configure Brevo for authentication to work:

### 1. Get Brevo API Key
Visit: https://app.brevo.com/settings/api-keys
- Sign up for free account (300 emails/day included)
- Click "Generate New API Key"
- Copy the key

### 2. Verify Sender Email
Visit: https://app.brevo.com/settings/sender-emails
- Add your email (e.g., `noreply@garieva-prince.com`)
- Verify via email link sent to your inbox
- This is REQUIRED for OTP delivery

### 3. Update Environment Variables
Add these to your deployment:
```bash
BREVO_API_KEY=your-brevo-api-key
BREVO_SENDER_EMAIL=noreply@garieva-prince.com  # Must be verified!
```

**Without Brevo configured, authentication will fail!**

---

## 🔐 Production Security Checklist

- [x] ✅ Never commit `.env.production` to Git (add to .gitignore)
- [ ] Use platform secrets instead of file-based secrets
- [x] ✅ Generate strong random values for AUTH_SESSION_SECRET (32+ chars)
- [x] ✅ Generate a strong random value for AUTH_OTP_PEPPER (32+ characters)
- [ ] Enable HTTPS on all routes (automatic on most platforms)
- [ ] Set up database backups
- [ ] Configure rate limiting in platform settings
- [ ] Add monitoring/alerting (Sentry, UptimeRobot)

---

## 🧪 Post-Deployment Verification

After deploying, test these features:

### Authentication Flow:
1. Visit `/account/sign-in`
2. Enter email address
3. Check email for OTP code (via Brevo)
4. Verify email and create account
5. Complete profile setup

### Public Features:
- ✅ Homepage displays
- ✅ Product catalog browsing
- Cart and checkout currently render informational or empty states. Store payment proof submission is pending.

### Admin Features (after admin user created):
- Resale payment approval and order management
- NFC inventory and provisioning scaffold

---

## Rollout references

- [Production runbook and launch checklist](PRODUCTION.md)
- [Cloudflare Worker rollbacks](https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/)

## Rollout status

Cloudflare Workers with D1 and R2 is the production target. Production
migration state, the live release, and end-to-end Brevo delivery remain
unverified. Physical NFC hardware validation is still blocked. Phase 18 did
not change production.
