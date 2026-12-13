# Phase 19 UI/UX audit

Date: 2026-12-12. Task GP-P19-001. Source baseline: branch `codex/liquid-glass-admin-ux`, HEAD `f64b720`. The roadmap's `98d7dc6` baseline is historical. Audit only: no application changes, migrations, dependencies, commits or deployment. Existing modified GP_CONTEXT.md preserved.

## Prioritized findings

| Priority | Finding and source evidence | Recommended acceptance criterion |
|---|---|---|
| High | Catalog explicitly emits null image URLs in `src/lib/db/d1/catalog.ts:24,45,79`; product detail and showcase have placeholder branches. `0013_product_media.sql` already stores ordered object keys and alt text. | Phase 22 reuse media repository, batched card reads and ordered detail gallery; validate public/private boundaries. |
| High | `src/lib/admin/operations.ts:36-65` caps lists at 100; `catalog-record-table.tsx` searches only received records. An older record can appear absent. | Server pagination/search with totals; test over 100 records. |
| High | Documentation can misdirect operations: PRODUCTION_SUMMARY says 13 migrations, active resale/coupons and informational checkout; current chain has 19 and active checkout API/UI. PRODUCTION.md COMMERCE gate repeats stale informational-checkout claim. | Use source and ADMIN_OPERATIONS for current scope; label historical reports explicitly before release. |
| Medium | Glass is applied to content cards, forms, tables and dashboard cards by `globals.css:583-746`, not just navigation. Overlapping definitions at 242/270, 279/late overrides, 541/late table styles complicate computed-style reasoning. | Consolidate cascade incrementally; solid content planes and restrained floating chrome. |
| Medium | `globals.css` is 54,934 bytes; hardcoded gray/white values and 12/13px admin text coexist with shared radius tokens. This is a maintainability/legibility risk, not measured runtime slowness. | Semantic colors, text/spacing scale and regression screenshots before removing rules. |
| Medium | `add-to-cart.tsx` combines size/color and owns variant state separately from restock; no query-parameter initialization shown. | Single validated variant state for price, media, availability and restock in Phase 23. |
| Medium | `catalog-record-table.tsx` mounts editor/stock forms per row; campaign assignments are a separate editor; products and variants live on separate screens. | Measure task completion with representative records; consolidate contextual edit workflow without weakening writes. No click-time measurement made. |
| Medium | `site-footer.tsx:1` is client-rendered solely for pathname exclusion on admin routes. Table row editors and shell are other hydration review candidates. | Consider layout-based footer separation; profile before changing useful interactive boundaries. |
| Medium | Wishlist and archive-sales pages explicitly show unavailable/closed states, while footer advertises both. | Do not market proposed features as implemented; agree archive publishing model. |

## Accessibility and responsive source review

Existing strengths: global focus-visible outlines (`globals.css:44`), skip link, native dialog navigation, table caption/column scopes, status messages, reduced-motion and reduced-transparency rules (`797+`), and late touch-target overrides. Do not report their absence based on earlier commits. Remaining verification: keyboard/focus return, screen-reader table semantics after mobile card styling, 200% zoom, contrast over actual photos, touch targets and horizontal overflow at 390/768/1024/1440/1920. The reduced-transparency fallback is 96% white, not fully opaque; broad unsupported-backdrop fallback coverage needs checking (the explicit supports block is localized). These are audit risks, not confirmed WCAG failures.

## Security boundaries

Preserve page and API authorization, Zod schemas, parameterized D1 access, server pricing/reservation, unique bank transaction IDs, unpaid cancellation, claim expiry and one-active-claim invariant. Tests cover these locally; this is not a penetration test. Payment proofs/challans remain private; catalog media is not integrated yet. NFC provisioning is a disconnected scaffold, not cryptographic proof. No production credentials/data accessed.

## Reconciliation

README's passwordless target omits implemented password login/recovery and its Phase 16 status is historical. `ADMIN_OPERATIONS.md` accurately describes current catalog, MMQR and retired resale. PRODUCTION.md records a historical 2026-12-06 migration verification; this audit does not independently reconfirm it. Phase 21 features such as grouped/searchable navigation and breadcrumbs already exist in `admin-shell.tsx`; do not rebuild them blindly. See capability matrix and implementation roadmap for current states and validation.
