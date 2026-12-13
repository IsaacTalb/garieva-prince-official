# Component inventory — Phase 19

Paths beginning with `src/` are repository-relative; other component paths are relative to `src/components/`, with adjacent filenames inheriting the listed directory. Implemented means present in source, not production-certified.

| Existing component / infrastructure | Status and reuse guidance |
|---|---|
| `src/app/globals.css` | Glass variables, radius scale, focus states, responsive rules and reduced preferences implemented; consolidate overlapping cascade. |
| `shared/site-header.tsx` | Interactive search/mobile navigation; keep native semantics and focus handling. |
| `shared/site-footer.tsx`, `page-intro.tsx`, `empty-state.tsx` | Reuse content primitives; footer client boundary is a simplification candidate. |
| `admin/admin-shell.tsx` | Grouped searchable navigation, mobile details menu, breadcrumb and selected states already implemented. Collapse/inspector are proposed. |
| `admin/catalog-record-table.tsx` | Client filtering, mobile table labels, per-row editors; no whole-dataset pagination. |
| `admin/catalog-editor.tsx`, `catalog-operation-form.tsx` | Metadata, campaign assignment and stock workflows; reuse server mutation contract. |
| `admin/homepage-cover-form.tsx`, `storefront/cover-media.tsx`, `cover-countdown.tsx` | Existing homepage modes; not a general CMS. |
| `storefront/product-showcase.tsx`, `campaign-list.tsx` | Product/campaign display; actual gallery/media integration missing. |
| `checkout/add-to-cart.tsx`, `cart-storage.ts`, `checkout-flow.tsx` | Active local cart and checkout UI; keep server price/stock authority. |
| `admin/payment-review-form.tsx`, `orders/delivery-challan-admin.tsx` | Real payment review/private documents; never decorative optimistic approval. |
| `account/sign-in-form.tsx`, `profile-form.tsx` | Password/OTP/account settings implemented; keep auth boundaries. |
| `ownership/claim-ownership-form.tsx`, `ownership-transfer-controls.tsx` | Claims/transfers implemented; cryptographic NFC remains separate. |
| `src/lib/admin`, `src/lib/db/d1`, `src/schemas` | Reuse repositories, validation, audit and authorization; avoid parallel CMS/data layer. |

Proposed reusable design-system gaps: explicit Button/IconButton API, semantic surfaces, unified fields, status badge, skeleton, confirm dialog, toast and paginated DataTable. Existing CSS classes and native HTML already cover portions; inventory callers before replacements. No generic primitives were added in Phase 19.
