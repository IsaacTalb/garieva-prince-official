# Phase 21 independent review

Task: GP-P21-28-RESUME. Reviewed 2026-12-12; read-only source review with this report as the only write. No production access, commits, pushes or deployments.

## Verdict
Partial implementation; not phase-complete. No critical/high-severity security defect identified in the reviewed changes. Targeted tests pass (6/6), but do not establish runtime accessibility or complete phase acceptance.

## Actionable findings

### Medium — globally relevant filters remain page-local
`src/components/admin/catalog-record-table.tsx:26-59,73-80` derives campaign status choices and filters stock from only the current 25 rows. `src/lib/admin/operations.ts:70-76,99-103` only supports global visibility. An out-of-stock inventory item or published campaign on another page cannot be retrieved using the corresponding filter; page totals describe unfiltered data. The new labels honestly say “this page,” but this remains a roadmap acceptance gap. Add server-side campaign-status/stock filters with count and pagination using the same predicates, and fixtures beyond the first page.

### Medium — “Verified paid orders” includes deposit-only orders without explaining that metric
`src/lib/admin/dashboard.ts:117-120` counts approved payments regardless of remaining balance. `src/app/admin/page.tsx:111-116` labels this “Verified paid orders.” The test at `tests/admin-catalog.test.ts:261-265` explicitly counts a 10,000 deposit against 75,000 merchandise as one paid order. This matches the existing checkout status convention (`src/lib/checkout/review-actions.ts:52`) and is NOT an inflated cash-receipts bug. However, the UI's deposit explanation only defines receipts. Rename this to approved-payment orders and explicitly explain deposits, or separate fully paid versus deposit-approved counts using balance_due. Do not silently alter checkout business semantics.

### Low — pagination wrapper depends on source SQL formatting
`src/lib/admin/operations.ts:95-97,106-112` intercepts only a literal trailing LIMIT 100 and strips from the first ORDER BY. Current queries work, but adding a semicolon, changed limit or nested ordered subquery could silently bypass paging or corrupt SQL. Prefer explicit allowlisted query definitions/builders; at minimum cover every section and fail closed when a record query is not transformed.

### Low — visible placeholder separators
`src/app/admin/[section]/page.tsx:51` and `src/app/admin/page.tsx:118` display question marks between metadata. Replace with intentional punctuation or semantic markup.

## Verified properties and limits
- Query values are bound. Sort/direction/visibility are schema allowlisted; identifier lists are internal. LIKE escapes backslash, percent and underscore. No SQL injection path identified for current callers.
- 25-row paging clamps excessive page numbers; name ordering includes ID tie-breaker. Product fixture verifies 121 rows, last-page size, beyond-100 search, direction, hostile input, visibility and literal percent. Zero-result, duplicate-name, array searchParams, inventory/category/campaign/transfer cases lack direct behavioral coverage.
- Authorization still precedes section/dashboard reads (`[section]/page.tsx:16`, `admin/page.tsx:28`). Mutation authorization code was not changed by this patch. Existing super-admin denial test passes. Browser/non-admin route rejection was not executed.
- Receipts sum actual approved payment amounts with verified transaction and review timestamp, not order totals. Placement stores COD deposit separately from remaining merchandise balance and excludes delivery fees from payment amount. Current schema makes payment order_id unique and checkout order_id primary, preventing join multiplication. Missing-table test passes. No real D1 data accessed.
- Transfers count unexpired pending workflow states; email failures and activity are real table queries. Tests do not yet exercise these nonempty cases or expired/completed transfers.

## Original roadmap acceptance still open
Read original roadmap from `C:/Users/isaactalb/.openclaw/media/inbound/GP_Phases_19-28---7db48c0f-1833-4049-b1b1-fa48e5392c57.md`, Phase 21 lines 174-211 (not repository media/inbound).
- Appropriate dashboard date filters and NFC readiness/unavailable representation.
- Global relevant filters and broader useful sorting beyond primary-field/ID.
- Verify collapsible desktop sidebar, accessible mobile navigation, grouped/selected navigation, breadcrumbs, searchable navigation, quick-create, loading/empty states and detail navigation against actual runtime. Optional inspector is not mandatory.
- Desktop/mobile, keyboard/accessibility, non-admin rejection and role restriction runtime evidence.
- Required design skills/preflight completion remains unverified per checkpoint.

## GP_CONTEXT.md provenance
Git diff shows replacement from 1,853 lines to 164 lines, removing substantial historical context and replacing it with a design-oriented master context. Filesystem LastWriteTime is 2026-12-10 21:52, whereas reviewed operations/dashboard changes are 2026-12-12 15:13/15:12. Together with the checkpoint's explicit pre-existing unrelated-change warning, this is evidence the reduction predates this Phase 21 continuation, not evidence it was introduced by the current patch. Timestamps are not authorship proof; uncommitted git diff alone cannot attribute the edit. No restoration performed. Compare historical HEAD content with retained project docs and seek owner confirmation before restoring/reconciling needed historical constraints.

## Execution evidence
Command: `node --conditions=react-server --import=tsx --test tests/admin-catalog.test.ts`
Result: exit 0; 6 tests, 6 pass, 0 fail. Fixture replays migration files into disposable SQLite. This review did not run a full build, browser tests, production queries or migrations against persistent databases.

Next: resolve metric definition and global filters, expand behavioral coverage, then complete remaining Phase 21 runtime acceptance. No new external approval needed for authorized local follow-up.
