# CMS and storefront redesign handoff

Build order: 0021 and typed data access; admin workflow; public homepage; individual product page; Liquid Glass chrome. This work preserves the storefront's checkout and inventory decisions, existing public product media, private object access, and the Digital Passport.

## Review and acceptance

| Area | Implementation and review notes |
| --- | --- |
| CMS activity | Admin mutation responses use `{ success, message, data }`, with Sonner notifications. Binary and redirect responses keep their native format. The Activity page is authenticated and lists recent changes newest first. Existing cross-service operations retain their domain audit; if a supplemental CMS entry fails after a committed mutation, the user is warned rather than told the mutation rolled back. |
| Admin tables | Product/catalog and order tables use URL-backed search, sorting and pagination. Catalog supports bulk visibility with an atomic audit. Orders support opening individual records and copying selected references, not bulk payment changes. Use hiding/archiving rather than removing records needed by transactional or ownership history. |
| Product assets | Upload JPEG, PNG, WebP, GIF, MP4, or WebM directly from the product form. Images are processed by the Worker Images binding; GIFs also get a still poster. Short videos do not require a poster. The published gallery reads media from the existing public R2 bucket through the storefront, independent of a CDN URL. |
| Homepage | Scheduled CMS rows are queried on the server in stable order. A missing or empty hero configuration preserves the existing cover. Preview scheduling and playback around both boundaries before enabling a campaign. |
| Product pages | Confirmed route: `src/app/(store)/products/[slug]/page.tsx`. Existing checkout/cart/restock logic remains responsible for purchases and availability. Add verified product measurements, fit, care and returns copy before presenting those as brand policy. |
| Liquid Glass | Restrict refraction to secondary chrome and keep primary controls solid. Verify supported iOS Safari on a real device along with reduced motion and reduced transparency; Linux browser results cannot certify WebKit refraction. |

## Rollout guard

`0021_cms_content_and_activity.sql` adds empty tables and indexes; it does not replace `product_media` or backfill existing records. Review the production D1 backup and ledger before updating `main`: a main push can apply pending Cloudflare D1 migrations via GitHub Actions independently of the Foundation checks. Wait for the migration check and verify the tables before separately deploying a Worker. Do not run production SQL or upload customer files as part of preview verification.

## Mobile navigation and storefront finish

The storefront uses a compact mobile header through 900px: menu, readable centered wordmark, and direct bag access. Shop, About, Digital Ownership, and Profile remain available in a native modal with keyboard dismissal and focus return. Opening the mobile menu disables the header lens so only the menu lens is active. Desktop links remain inline.

Photography remains the focus of the catalog and product detail. Product cards, campaign surfaces, search, and commerce cards use frosted tints and subtle edges instead of stacking filters. Primary purchase actions remain high contrast. Real optical layers respect reduced transparency and forced colors; test Safari refraction on a physical iPhone before signing off.

## Product editor, cover controls, and brand pages

- **Products → Edit:** select or drop up to 12 files (5 MiB each) and choose **Upload to storefront**. Upload verifies the stored file and then attaches it. For a hidden product or with storefront upload off, upload private drafts. **Publish drafts** retries prior private files separately. **Find previously stored files** can attach an already-stored, unattached public object without pasting a URL.
- **Size and color availability:** add/edit variants and update variant stock in the product editor using the existing catalog operations. Enter actual garment measurements in the separate Size chart; pick cm or inches. Unset measurements stay blank and the storefront shows a size-guide fallback when a chart is absent.
- **Collections and Drops → Edit cover:** choose a published asset or enter its public CDN URL, add alt text where useful, and set the visible area in the 16:9 preview. The horizontal and vertical focus points change the displayed framing without overwriting the original. Public pages show covers only for campaigns already eligible to appear. Campaign cover controls also accept local photo, video, and GIF files for private preview. Use the published asset for the live cover; a draft never auto-publishes.
- **About Us and Digital Ownership:** branded copy explains garment passports, eligibility, privacy and the difference between a scan and authenticity verification without claiming universal availability.
- D1 migrations `0022_product_size_charts.sql` and `0023_campaign_covers.sql` add data without rewriting product, inventory or campaign rows. Review the backup/ledger before a push to `main` and deploy the Worker separately.

## Create screens and homepage cover priority

The product create form can select up to 12 photos, videos or GIFs before Save. Saving a visible product attaches selected media automatically when storefront upload is checked. Individual confirmed failures can be retried without recreating the record. Review the gallery before re-uploading if the request outcome was uncertain. Collection and drop create still stage one optional cover and open its cover editor. The existing public media pickers and explicit published-library workflow remain separate. Inventory and category forms use the same clearer field grouping and save controls. Staff restock creation is limited to eligible sold-out products/variants, requires confirmation that the customer requested notifications, and never sends an immediate email.

In Website Settings, Coming Soon and Brand media take priority over CMS hero rows while those modes are active. Live mode (including after a countdown ends) uses scheduled CMS heroes or the default cover. Announcements and promotional blocks retain their own scheduling. Static images and supported public motion media can be used for the brand cover.

**Product colorways:** Set a colorway name and use the swatch picker or hex field on an admin variant. The swatch is shared across sizes with the same name in that product. Set available stock to zero on each visible variant in a colorway to show it as sold out; hidden variants do not count toward availability. Customers can preview a sold-out color, but cannot add it to their bag.

**When a product has no photo in the shop:** Check gallery status and whether the product is visible. Use **Publish drafts** for private gallery files, or **Find previously stored files** for public-bucket objects not attached to the gallery. Private originals are never used as a storefront fallback. The production `PRODUCT_MEDIA_PUBLIC` binding is attached to the existing `garievaprinceofficial` bucket and must remain separate from private media. The Worker still needs its R2 S3 settings to stage or recover private drafts.
