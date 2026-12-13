# Garieva Prince — Development Phases 19–28

Apple-inspired Liquid Glass UI/UX, SKYLRK-inspired storefront, and admin CMS roadmap.

**Repository:** https://github.com/IsaacTalb/garieva-prince-official  
**Baseline reviewed:** `main`, revision `98d7dc6703447f07b4ed36715949672bab0d63bb`  
**Usage:** Save this file in the repository (for example, `docs/design/PHASES_19-28.md`). Give Codex the master context and request one phase at a time. Reconcile this roadmap against the current local checkout before implementing. These are proposed phases, not completed work.

## Contents

- [Master context](#master-context)
- [Phase 19 — Repository reconciliation and design audit](#phase-19--repository-reconciliation-and-design-audit)
- [Phase 20 — Apple Liquid Glass design system](#phase-20--apple-liquid-glass-design-system)
- [Phase 21 — Professional admin dashboard redesign](#phase-21--professional-admin-dashboard-redesign)
- [Phase 22 — Product CMS and R2 media library](#phase-22--product-cms-and-r2-media-library)
- [Phase 23 — SKYLRK-inspired individual product pages](#phase-23--skylrk-inspired-individual-product-pages)
- [Phase 24 — Homepage and storefront experience](#phase-24--homepage-and-storefront-experience)
- [Phase 25 — Advanced CMS and business operations](#phase-25--advanced-cms-and-business-operations)
- [Phase 26 — Digital passport, account and wardrobe](#phase-26--digital-passport-account-and-wardrobe)
- [Phase 27 — Cart, checkout and payment experience](#phase-27--cart-checkout-and-payment-experience)
- [Phase 28 — Performance, accessibility, security and release QA](#phase-28--performance-accessibility-security-and-release-qa)

## Master context

Apply these instructions to every phase. They may also be saved separately as `GP_DESIGN_CONTEXT.md`.

You are a senior full-stack engineer, creative director, UX researcher, product designer, accessibility specialist and security engineer continuing development of Garieva Prince.

### Design references

- https://skylrk.com/products/domo-m-frog?variant=46444675072179
- https://github.com/s1gmamale1/apple-design-skills
- https://github.com/lucaperullo/simple-liquid-glass
- https://github.com/emilkowalski/skills/blob/main/skills/apple-design/SKILL.md
- https://developer.apple.com/design/human-interface-guidelines/materials
- https://developer.apple.com/documentation/technologyoverviews/liquid-glass

Use these as design and interaction references, not as sources of copyrighted brand assets, proprietary implementation or content to copy. The exact SKYLRK reference URL was inaccessible during the earlier review; verify it independently if available.

### Technology

Preserve Next.js 16.2.10 App Router, React 19, TypeScript, Tailwind CSS 4, Cloudflare Workers and OpenNext, D1, R2, Brevo, custom D1 authentication, and NXP NTAG 424 DNA digital garment identity. Reconcile version numbers against the actual checkout. Do not introduce Supabase, Clerk, Auth0, PostgreSQL or Vercel as new production dependencies.

### Mandatory preflight

1. Run `git status` and inspect the current branch and recent commits.
2. Preserve all existing user modifications.
3. Read `AGENTS.md`, `GP_CONTEXT.md`, `GP_DESIGN_CONTEXT.md` (if saved separately), `README.md`, `docs/PRODUCTION_SUMMARY.md`, `docs/ADMIN_OPERATIONS.md`, and `docs/PRODUCTION.md`.
4. Reconcile stale documentation against current source code, migrations and tests.
5. Read relevant Next.js documentation under `node_modules/next/dist/docs`.
6. Inspect installed Apple design skills and Emil Kowalski's separate apple-design reference.
7. Identify existing components and reusable infrastructure before creating replacements.
8. Report scope and concrete problems found.

### Design philosophy

Create an original premium streetwear and digital ownership platform. Combine SKYLRK-inspired product presentation, Apple-inspired interaction quality, iOS Liquid Glass navigation materials, macOS-inspired administrative workflows and GP's own brand identity.

Separate content from interactive controls. Use Liquid Glass selectively on floating navigation, toolbars, selected overlays and meaningful interactive surfaces. Keep tables, forms, photographs and long-form content readable and visually stable. Avoid excessive blur, generic gradient cards, decorative animation, unnecessary pill shapes and generic SaaS templates. Use the existing GP color palette and licensed typography. Do not redistribute Apple's proprietary fonts or icons without permission.

### Interaction and engineering requirements

- Mobile-first responsive design; keyboard accessibility, visible focus, screen-reader support and WCAG AA contrast.
- Reduced motion and reduced transparency where available, plus an opaque fallback.
- Meaningful loading, empty, error and success states; predictable action placement; interruptible animations; no blocked actions or horizontal overflow on mobile.
- No fake controls or fake business metrics.
- Server Components by default; small Client Component boundaries; reuse existing authorization and repositories.
- Zod validation at server trust boundaries, parameterized D1 queries, request-scoped deduplication where appropriate, server-side pagination for large records.
- Responsive R2 delivery, explicit public/private separation, no shared caching of private or user-specific data.
- No unnecessary dependencies or unnecessary full-page refreshes.

### Security and working restrictions

Preserve authentication, authorization, ownership, checkout, inventory and audit protections. Never expose NFC AES keys, OTP secrets, claim codes, sessions, provider credentials or private media URLs to unauthorized parties. Never replace real NFC verification with a simulated success state. Preserve permanent garment identities and ownership history. Do not revive retired resale or coupon features without explicit authorization. Do not weaken payment approval, transaction uniqueness, stock reservation or claim issuance rules.

Do not rebuild the entire application, reset databases, delete production records, run production migrations, deploy, push or commit without explicit approval, print secrets or start a later phase automatically. If schema changes are necessary, use additive migrations with the next unused number, test against disposable local databases and document rollout requirements.

### Required validation and final report

Run relevant tests and the following commands, using the repository's current scripts:

```powershell
npm run lint
npm run typecheck
npm test
npm run build
npx opennextjs-cloudflare build
```

Perform a production-configuration dry run when supported. Test responsive layouts using browser tooling where available. If Windows OpenNext preview encounters the known `ChunkLoadError`, report the actual failure. Use Linux or WSL preview when available. Never claim runtime validation based on a build alone.

For every phase report: current problems, improvements implemented, design rationale, changed files, migrations, before/after measurements where available, tests, security/accessibility review, limitations, remaining tasks and recommended next phase. Update relevant documentation accurately. Stop after the requested phase.

---

## Phase 19 — Repository reconciliation and design audit

**Skills:** `apple-design`, `apple-design-foundations`, `apple-design-web`, `apple-design-tactics`.

Read the master context and follow all instructions. Execute Phase 19 only: Repository Reconciliation and UI/UX Audit.

Inspect the latest working tree rather than assuming previous phase documentation is accurate.

Audit:

- `src/app/`, `src/components/`, `src/app/globals.css`
- `src/lib/admin/`, `src/lib/db/d1/`, `src/schemas/`
- `cloudflare/migrations/`, `tests/`, `wrangler.toml`, `package.json`

Inspect existing admin, storefront, checkout, authentication and ownership interfaces. Use browser screenshots at 390px, 768px, 1024px, 1440px and 1920px widths where practical. Study the supplied SKYLRK product-page reference. If inaccessible, report the limitation rather than inventing observations.

Identify:

1. Existing Liquid Glass CSS and reusable components.
2. Inconsistent typography, spacing, colors and radii.
3. Accessibility and mobile usability problems.
4. Unnecessary client-side hydration.
5. Duplicated or oversized CSS.
6. Placeholder pages and incomplete CMS capabilities.
7. Missing product media integration.
8. Admin workflows that require excessive clicks.
9. Current database schema and migration dependencies.
10. Documentation that conflicts with implemented checkout, authentication, resale retirement or catalog publishing.

Create:

- `docs/design/UI_UX_AUDIT.md`
- `docs/design/DESIGN_DIRECTION.md`
- `docs/design/COMPONENT_INVENTORY.md`
- `docs/design/CMS_CAPABILITY_MATRIX.md`
- `docs/design/IMPLEMENTATION_ROADMAP.md`

Separate implemented, partially implemented, retired, proposed and production-unverified features. Record baseline performance measurements using disposable test data when possible. Do not implement a broad redesign during this phase. Finish with a prioritized audit and stop.

---

## Phase 20 — Apple Liquid Glass design system

**Skills:** `apple-design-foundations`, `apple-design-materials`, `apple-design-motion`, Emil's Apple Design reference.

Read the master context and Phase 19 audit documents. Execute Phase 20 only: Garieva Prince Design System.

Create a unified design system by refining the existing `globals.css` tokens and reusable components. Do not replace the entire application CSS blindly.

Define tokens for brand colors, background and foreground, standard content surfaces, regular and clear glass materials, borders, shadows, elevation, typography hierarchy, spacing, corner radii, motion timing and easing, status colors, focus indicators and responsive breakpoints.

Create or consolidate reusable components where justified:

- Button and IconButton
- GlassSurface and GlassToolbar
- TextInput, Textarea and Select
- SearchField
- Checkbox, Switch and SegmentedControl
- ColorSwatch and SizeSelector
- Dialog, Sheet and Drawer
- Tabs and Breadcrumb
- StatusBadge
- DataTable
- Skeleton
- Toast
- EmptyState
- ConfirmDialog

Use semantic HTML and existing `lucide-react` icons. Use regular CSS materials first.

Evaluate `simple-liquid-glass` in one isolated prototype only. Inspect its current implementation, package license, bundle cost, browser compatibility and hydration behavior. If it demonstrably improves the experience, document a limited integration. Otherwise retain CSS without adding the dependency. Never apply heavy refraction to every component.

Provide solid fallbacks for unsupported backdrop filters, reduced transparency and low-performance devices. Read Emil Kowalski's skill and implement interruptible transitions. Add a motion dependency only if a justified interaction cannot be implemented adequately with existing tools.

Create `docs/design/DESIGN_SYSTEM.md` with usage rules and examples. Test every interactive component for keyboard access, focus handling, reduced motion and readable contrast. Do not redesign individual product pages or admin business logic in this phase. Validate and stop.

---

## Phase 21 — Professional admin dashboard redesign

**Skills:** `apple-design-os`, `apple-design-interaction`, `apple-design-materials`.

Read the master context and completed design system. Execute Phase 21 only: Admin Workspace and Dashboard Redesign.

Inspect:

- `src/components/admin/admin-shell.tsx`
- `src/app/admin/layout.tsx`
- `src/app/admin/page.tsx`
- `src/app/admin/[section]/page.tsx`
- `src/lib/admin/dashboard.ts`
- `src/lib/admin/operations.ts`
- `src/components/admin/catalog-record-table.tsx`

Preserve existing admin roles, server-side authorization, routes and operational functionality.

Build a professional macOS-inspired workspace with:

1. Collapsible desktop sidebar.
2. Accessible mobile navigation.
3. Grouped navigation and selected states.
4. Contextual page titles and breadcrumbs.
5. Searchable navigation.
6. Quick-create actions.
7. Optional contextual record inspector.
8. Consistent loading and empty states.

Improve dashboard overview using actual D1 data: orders awaiting payment, paid orders, verified revenue, products and variants, low-stock inventory, upcoming drops, failed confirmation emails, pending ownership transfers, NFC readiness when supported by actual records, and recent admin activity.

Implement appropriate date filters where supported. Define every metric clearly. Revenue must represent actual verified transactions, not pending orders, deposits incorrectly counted as full revenue or fictional values. Use unavailable states for unsupported metrics.

Replace the current limited table experience with reusable record-management interfaces supporting server-side search, pagination, sorting, relevant filters, row-level actions, meaningful status badges and record detail navigation.

Keep the administrative workspace solid and readable. Use Liquid Glass sparingly for navigation and floating controls. Avoid a separate heavyweight modal or animation runtime in every table row. Maintain authorization at both page and mutation boundaries.

Update admin operations documentation. Validate desktop and mobile layouts, non-admin access rejection and role restrictions. Stop after Phase 21.

---

## Phase 22 — Product CMS and R2 media library

Read the master context and previous phase reports. Execute Phase 22 only: Product CMS, Variant Management and R2 Media Library.

Inspect:

- `src/components/admin/catalog-editor.tsx`
- `src/app/api/admin/catalog/route.ts`
- `src/lib/db/d1/catalog.ts`
- `src/lib/db/d1/products.ts`
- `src/lib/db/d1/variants.ts`
- `src/lib/db/d1/product_media.ts`
- `src/schemas/catalog.ts`
- Existing R2 utilities and current migration chain

The reviewed catalog implementation explicitly returns null image URLs. Trace and resolve this integration gap. Build a dedicated product editing experience using existing routes where suitable.

### General

- Product name, slug, short caption, full description
- Category, collection and drop
- Material and care information, size guide
- Price in MMK
- Visibility and publishing status

### Variants

- Size, color name and color HEX
- SKU if needed, variant price, stock and visibility
- Variant-specific media

### Media library

- Multiple image uploads, front/back/detail labels, featured image
- Drag-and-drop ordering with keyboard alternative
- Image previews, alternative text, replace and remove actions
- Upload progress and safe file validation
- Optional video and GLB support after validation

Connect existing `product_media` records and R2 object keys to the storefront. Do not add a duplicate product media system. Use efficient batched queries for product cards and an ordered gallery lookup for product details; avoid N+1 database queries.

Use server-controlled public R2 URLs for approved public product media. Keep payment proofs, customer documents and delivery files private. For unpublished media requiring confidentiality, use private staging until publication. Hiding a product does not automatically make an already-public R2 object confidential.

Validate ownership of referenced media keys before deletion. Handle partial R2/D1 failures and orphan cleanup safely. Create a product preview workflow protected by administrator authorization. Add draft, publishing and unsaved-change handling where supported. Preserve existing product IDs, slugs, variants and physical item relationships.

Do not change stock through unrelated metadata writes. Add audit records for sensitive administrative mutations. Create additive migrations only when existing schema is insufficient.

Test migration replay, media validation, authorization, product visibility, image ordering, storefront image queries and rollback behavior. Document the complete client workflow for adding a new product. Stop after Phase 22.

---

## Phase 23 — SKYLRK-inspired individual product pages

**Skills:** `apple-design-web`, `apple-design-motion`, `apple-design-interaction`.

Read the master context and completed product CMS implementation. Execute Phase 23 only: Premium Individual Product Page Experience.

Inspect:

- `src/app/(store)/products/[slug]/page.tsx`
- `src/components/checkout/add-to-cart.tsx`
- `src/components/storefront/restock-notification-form.tsx`
- `src/lib/db/d1/catalog.ts`
- Product media and variant data

Use the supplied SKYLRK page as a visual reference, not as a template to copy.

### Desktop

- Large, dominant product photography and minimal visual distractions
- Gallery thumbnails and sticky purchase/details column where appropriate
- Clear product name, caption, price, color selection, size selection and size guide
- Add-to-bag action and product information

### Mobile

- Full-width swipeable gallery, touch-friendly image navigation
- Responsive typography and readable size/color controls
- Sticky purchase action respecting safe-area insets
- Accessible information sheets

### Product gallery

- Front, back, detail and lifestyle images
- Image zoom and fullscreen media viewer
- Keyboard and touch navigation
- Variant-specific images
- Reserved image dimensions to prevent layout shifts
- Optional genuine 3D view when a valid GP model exists

### Product selection

Replace the combined size/color dropdown with separate accessible color and size controls. Use one consistent selected-variant state across price, availability, media, add to cart, restock notifications and variant URL parameters.

Handle valid deep-linked variants and invalid or hidden variants safely. Prevent purchasing nonexistent size/color combinations. Keep checkout pricing and stock validation server-side.

### NFC and digital identity

Include a concise explanation of GP digital garment ownership. Distinguish a generic catalog product from an individual physical garment. Do not display a fake ownership certificate or authenticity verification for an unverified product. Only show a 3D or NFC feature when actual data and functionality are available.

Use Liquid Glass for selected gallery and floating purchase controls, not over product photography itself. Maintain fast initial rendering; lazy-load nonessential viewers, video and 3D assets.

Test variant switching, gallery behavior, sold-out products, restock subscriptions, cart addition and mobile accessibility. Stop after Phase 23.

---

## Phase 24 — Homepage and storefront experience

Read the master context and completed design system and product-page phases. Execute Phase 24 only: Premium Storefront Redesign.

Inspect the current homepage, SiteHeader, SiteFooter, cover-media, cover-countdown, product-showcase and campaign components. Preserve the existing floating-product identity where it contributes to GP's brand.

Improve homepage, global navigation, shop/catalog, collections, drops, archive, About page, search and footer.

Create a refined Liquid Glass navigation system.

### Desktop navigation

GP wordmark, Shop, Collections or Drops, Digital Ownership, Search, Cart and Account.

### Mobile navigation

Compact floating navigation, clear menu access, readable active states, safe-area support and no obstruction of checkout or product controls.

### Homepage

- Preserve existing CMS-controlled homepage cover modes.
- Improve image/video cover presentation.
- Make countdown states accurate.
- Support editorial campaign sections.
- Allow original GP photography to dominate.
- Keep the main catalog accessible without excessive scrolling.

### Catalog

Real product photography, product captions, color swatches, prices, accurate sold-out states, category and collection filters, search and sorting, responsive grids, useful loading and empty states.

Collections and drops must preserve existing publication and scheduling rules. Do not expose hidden products through direct links or filters. Implement archive only according to an agreed archive publishing model; do not accidentally make archived merchandise purchasable. Do not automatically implement or advertise wishlist functionality unless approved.

Use lightweight transitions and progressively enhanced navigation. Avoid heavy scroll-jacking and decorative full-screen animations. Measure homepage and catalog performance before and after changes. Update `docs/design/STOREFRONT.md`. Validate and stop.

---

## Phase 25 — Advanced CMS and business operations

Read the master context and completed CMS phases. Execute Phase 25 only: Website CMS and Operational Improvements.

Expand existing admin settings and publishing tools without creating a second administration system.

Implement an approved, structured CMS for:

- Homepage covers, promotional banners and announcement bars
- Featured products and editorial content sections
- Navigation and footer links
- About content, contact information and social links
- Shipping and returns information, FAQ and legal page content
- SEO titles/descriptions and Open Graph images

Use structured content blocks instead of arbitrary executable HTML or JavaScript.

Provide draft, preview, publish, unpublish, reorder and restore previous version (if revision storage is justified). Implement server-side validation, authorization and audit history. Ensure public cache invalidation or refresh after publication and visibility updates.

Improve inventory operations: stock adjustment reason and history, low-stock thresholds, safe bulk inventory adjustments, preview/validation before bulk operations, and export of permitted operational data. Bulk updates must preserve checkout reservations, physical product allocation and restock notification triggers.

Review category hierarchy and product assignments. Improve customer records with useful order summaries while minimizing personal information exposure. Add useful sales and operations reports based on actual verified D1 records.

Implement role-based visibility and mutation permissions consistent with the existing security model. Do not permit client-side privilege escalation. Keep super-admin controls protected. Do not add coupons or revive resale workflows without a separate business decision.

Document all CMS fields and the client's publishing workflow. Test authorization, publishing, stock consistency, audit logging and public-data visibility. Stop after Phase 25.

---

## Phase 26 — Digital passport, account and wardrobe

Read the master context. Execute Phase 26 only: Premium Customer Account and Digital Garment Passport Experience.

Inspect existing account, profile, wardrobe, orders, transfers, claim and piece routes. Preserve both currently implemented password and verified email-code authentication flows. Redesign the customer experience using Apple-inspired interaction and the GP design system.

### Account

Clear overview, profile information and avatar, account security, existing privacy settings, order history, wardrobe and ownership transfers.

### Wardrobe

Garment photographs, product names, permanent garment identifiers, ownership dates, ownership/verification status and individual digital passport links.

### Digital passport

Individual physical garment identity, product model, variant, collection or drop, permanent serial or public ID, actual authenticity verification state, current owner information where consent allows, and ownership history consistent with privacy rules.

Design the passport as a premium fashion identity experience with readable solid content and subtle floating glass controls. Support real 3D models only when valid assets are available. Distinguish static passport access, ownership registration and cryptographic NFC verification. Never label an unverified garment authentic. Keep the current NFC adapter's disconnected and unverified states accurate.

### Ownership transfers

Preserve existing recipient acceptance, sender confirmation, expiration and atomic ownership updates. Improve status feedback, explanations and confirmations without changing the ownership model. Do not expose private email addresses or claim codes publicly.

Do not introduce hardware provisioning, real AES keys or fabricated NFC verification in this phase. Maintain private response headers and authorization for account, order and wardrobe data. Verify previous owners lose control of transferred garments while retaining appropriate account access.

Validate all customer routes, mobile layouts, privacy settings and ownership security. Stop after Phase 26.

---

## Phase 27 — Cart, checkout and payment experience

Read the master context and `docs/ADMIN_OPERATIONS.md`. Execute Phase 27 only: Commerce and Payment UX.

Inspect existing cart storage, AddToCart component, cart page, checkout flow, checkout API, payment review API, admin order details, delivery challan management, manual checkout migrations and tests.

### Cart

Product thumbnail, selected size and color, accurate price, quantity controls, remove item, subtotal, empty cart, unavailable variant messaging and optional accessible cart drawer.

### Checkout

Contact details, delivery address, delivery options, order summary, existing MMQR workflow, full payment and existing deposit options, accurate payment reference instructions, clear pending verification state and final confirmation.

Preserve all established merchant QR, payment note, deposit and delivery fee rules. Do not invent merchant payment credentials or additional payment providers. Make payment states explicit and understandable. Never indicate successful payment before actual server-side approval.

Preserve:

- Server-side price validation
- Atomic inventory reservation
- Duplicate transaction rejection
- Authorized payment approval
- Cancellation and inventory restoration
- Confirmation email retry behavior
- Ownership claim-code issuance
- Private delivery challans

Improve admin order review with clear sections for customer information, purchased items, bank reconciliation, payment verification, delivery, email status, claim issuance status and audit history.

Require clear confirmation for financial and destructive actions. Do not fake optimistic success for financial operations.

Test price changes, insufficient stock, duplicate submissions, duplicate transaction IDs, cancellation, email failures and unauthorized access. Stop after Phase 27.

---

## Phase 28 — Performance, accessibility, security and release QA

Read the master context and all completed phase reports. Execute Phase 28 only: Final Integration, Quality Assurance and Release Readiness.

Perform a complete regression audit across homepage, catalog, individual product pages, collections and drops, archive, cart and checkout, authentication, customer profile, wardrobe, orders, digital passport, ownership claim and transfers, admin dashboard, product CMS, R2 media library, inventory, website publishing and admin payment review.

### Performance

Measure representative routes using browser tools and disposable seeded data.

Targets:

- LCP at or below 2.5 seconds
- INP at or below 200 milliseconds
- CLS at or below 0.1

Treat these as targets, not proof of production performance. Production Core Web Vitals require field data.

Check JavaScript bundle growth, hydration boundaries, glass-effect rendering cost, duplicate D1 queries, R2 image dimensions and transfer size, lazy-loaded media, navigation responsiveness, safe caching and slow-network behavior.

### Accessibility

Check keyboard navigation, screen readers, focus management, contrast, reduced motion, opaque glass fallbacks, responsive sizing and form errors.

### Browser compatibility

Test available Chrome, Edge, Firefox, Safari and mobile browser environments. Do not claim Safari or iPhone compatibility based solely on Chromium mobile emulation.

### Security

Review authentication, admin roles, public/private R2 access, file validation, CSRF defenses, query parameter handling, ownership authorization, claim-code protections and payment idempotency. Check that unpublished content and private customer information cannot be accessed through public API routes.

### Testing

Run the repository's full validation suite and OpenNext build. Replay the migration chain against a new disposable local database. Test the upgraded application against representative existing-data fixtures. Attempt a local Cloudflare runtime preview; report actual Windows preview limitations or Linux preview results.

Create:

- `docs/design/FINAL_DESIGN_REPORT.md`
- `docs/design/CLIENT_ACCEPTANCE_CHECKLIST.md`
- `docs/design/PERFORMANCE_REPORT.md`
- `docs/design/ACCESSIBILITY_REPORT.md`
- `docs/design/RELEASE_CHECKLIST.md`

Document required production migration reviews, backups, Worker configuration, environment secrets by name only, deployment order and rollback steps.

Do not run production migrations, deploy, push or commit. List unresolved hardware, email delivery, payment provider and production data verification separately from completed UI work. Stop and request human release approval.

---

## Progress checklist

- [ ] Phase 19 — Repository audit
- [ ] Phase 20 — Liquid Glass design system
- [ ] Phase 21 — Admin dashboard
- [ ] Phase 22 — Product CMS and R2 media
- [ ] Phase 23 — Individual product pages
- [ ] Phase 24 — Storefront redesign
- [ ] Phase 25 — Advanced CMS
- [ ] Phase 26 — Account and digital passport
- [ ] Phase 27 — Cart and checkout
- [ ] Phase 28 — Final QA and release readiness

## Example Codex instruction

```text
Read docs/design/PHASES_19-28.md and follow its master context.
Read .agents/skills/garieva-prince-design/SKILL.md if present,
and review the installed Apple design skills and previous phase reports.
Check the current git status and preserve all user changes.
Execute Phase 19 only.
Run the required validation, update documentation and stop.
Do not deploy, migrate production, push, commit or start Phase 20.
```

After completing and reviewing a phase, change the requested phase number and repeat. Do not execute all ten phases in one run.
