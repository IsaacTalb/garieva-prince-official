# CMS capability matrix — Phase 19

| Capability | State | Evidence / limit |
|---|---|---|
| Product metadata, visibility and prices | Implemented | catalog-editor, catalog schema and admin catalog API; media not included |
| Variants, visibility and separate stock adjustment | Implemented | admin catalog management and migration 0019; safe-delete checks preserve references |
| Categories | Partial | name/slug/visibility; hierarchy/description editing missing |
| Collections/drops | Implemented | migration 0016, campaign editor/assignment; scheduled Drops exposure does not hide general-shop products |
| Product media library/gallery | Partial | migration 0013 and product_media repository exist; catalog image URLs null; no complete admin library |
| Homepage cover | Implemented | migration 0014; live/countdown/media modes |
| Navigation/footer/legal/editorial revision CMS | Proposed | hardcoded components; no general revision publishing UI |
| Admin catalog search/filter/pagination | Partial | loaded 100-row window only; no server pagination. Public catalog separately performs server-side search with LIMIT 48 (`src/lib/db/d1/catalog.ts:5–18`). |
| Dashboard | Partial | real counts and unavailable-schema states in lib/admin/dashboard.ts; no verified-revenue/date-filter suite |
| Orders/manual MMQR | Implemented locally | checkout API, payment review and migration 0017; production merchant/email checks outstanding |
| Customers/users | Partial | review-only lists; no full customer operations workspace |
| Role management | Implemented | super-admin grants/revokes; not client-controlled privilege |
| Claims/transfers | Implemented locally | migrations 0005/0008/0018 and corresponding tests |
| NFC provisioning/crypto | Partial / blocked | disconnected hardware adapter; no authenticity success claim |
| Resale/coupons | Retired | migration 0015 retains historical records; coupon controls removed |
| Wishlist/archive sales | Proposed | explicit placeholder pages; do not revive automatically |
| Production behavior | Production-unverified in this audit | no live D1, R2, Brevo, payment, hardware or user-data checks |

## Schema dependencies

19 ordered migrations: 0001 core; 0002 categories; 0003 cart; 0004 historical coupons; 0005 claims; 0006 approvals; 0007 NFC events/consent; 0008 transfers; 0009 historical resale; 0010 private challans; 0011 restock outbox/triggers; 0012 passwords; 0013 media; 0014 homepage; 0015 resale retirement; 0016 catalog publishing; 0017 manual checkout; 0018 unique active claims; 0019 variant visibility. Tests replay this chain in disposable SQL.js. This is not remote D1 ledger verification.

Media schema currently has product_id/object_key/alt_text/position, not a complete variant-specific media model. Reuse it and assess additive schema needs during Phase 22. Retirement/restock/claim migrations have data effects: never blindly replay against production. No new migration in this phase.
