# CMS and storefront redesign handoff

Build order: 0021 and typed data access; admin workflow; public homepage; individual product page; Liquid Glass chrome. This work preserves the storefront's checkout and inventory decisions, existing public product media, private object access, and the Digital Passport.

## Review and acceptance

| Area | Implementation and review notes |
| --- | --- |
| CMS activity | Admin mutation responses use `{ success, message, data }`, with Sonner notifications. Binary and redirect responses keep their native format. The Activity page is authenticated and lists recent changes newest first. Existing cross-service operations retain their domain audit; if a supplemental CMS entry fails after a committed mutation, the user is warned rather than told the mutation rolled back. |
| Admin tables | Product/catalog and order tables use URL-backed search, sorting and pagination. Catalog supports bulk visibility with an atomic audit. Orders support opening individual records and copying selected references, not bulk payment changes. Use hiding/archiving rather than removing records needed by transactional or ownership history. |
| Product assets | The gallery editor accepts JPEG, PNG, WebP, AVIF, GIF, MP4 and WebM as appropriate; public attachments require assets already published in that product's approved CDN path. The upload preview uses private R2, and new unreviewed files are not automatically published. Verify private preview and public display with authorized R2 test objects before rollout. |
| Homepage | Scheduled CMS rows are queried on the server in stable order. A missing or empty hero configuration preserves the existing cover. Preview scheduling and playback around both boundaries before enabling a campaign. |
| Product pages | Confirmed route: `src/app/(store)/products/[slug]/page.tsx`. Existing checkout/cart/restock logic remains responsible for purchases and availability. Add verified product measurements, fit, care and returns copy before presenting those as brand policy. |
| Liquid Glass | Restrict refraction to secondary chrome and keep primary controls solid. Verify supported iOS Safari on a real device along with reduced motion and reduced transparency; Linux browser results cannot certify WebKit refraction. |

## Rollout guard

`0021_cms_content_and_activity.sql` adds empty tables and indexes; it does not replace `product_media` or backfill existing records. Review the production D1 backup and ledger before updating `main`: a main push can apply pending Cloudflare D1 migrations via GitHub Actions independently of the Foundation checks. Wait for the migration check and verify the tables before separately deploying a Worker. Do not run production SQL or upload customer files as part of preview verification.

## Mobile navigation and storefront finish

The storefront uses a compact mobile header through 900px: menu, readable centered wordmark, and direct bag access. Shop, About, Digital Ownership, and Profile remain available in a native modal with keyboard dismissal and focus return. Opening the mobile menu disables the header lens so only the menu lens is active. Desktop links remain inline.

Photography remains the focus of the catalog and product detail. Product cards, campaign surfaces, search, and commerce cards use frosted tints and subtle edges instead of stacking filters. Primary purchase actions remain high contrast. Real optical layers respect reduced transparency and forced colors; test Safari refraction on a physical iPhone before signing off.
