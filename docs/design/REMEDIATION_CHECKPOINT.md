# Phase 21 review remediation and Phase 22 staging checkpoint

## Implemented
- Replaced SQL interception with explicit per-section SELECT definitions and allowlisted builders. Count and page queries share predicates.
- Added global campaign status and product/variant stock filters, plus useful per-section sorts. Existing page-local controls are supplementary only.
- Renamed approved-payment order metric and explicitly explained deposit-approved orders are not necessarily fully paid.
- Added inclusive receipt-review date inputs; current operational counts are labeled snapshots. Added recorded NFC/QA counts with disconnected/unverified disclaimer (not authenticity).
- Replaced question-mark metadata separators with slashes.
- Added private product image staging API and product editor upload form. Authorization precedes body reads, cross-origin browser requests are rejected, streamed bodies capped at 5 MiB, MIME allowlist and signatures checked. Server controls object keys/private bucket. No object or signed URL returned.
- Atomic staging reservation enforces product existence, 20 active staged images/product and 10 reservation attempts/admin/minute. Failure records retained for reconciliation; nothing auto-publishes.

## Migration
0020_product_media_staging.sql is additive. Replayed in disposable SQLite fixtures only. Requires separate review/approval before production application. Existing product_media is unchanged; staging table is an upload-workflow ledger, not a second public media library. Failed/reserved records and possible orphan objects require an authorized reconciliation workflow before production rollout.

## Validation and limitations
Evidence: validation/remediation-{lint,typecheck,tests,build}.txt. 77 tests include real SQL pagination queries across every section (empty fixtures), duplicate-name stable boundaries, beyond-page campaign/stock filters, literal wildcard/injection cases, verified deposits/date filtering and mocked private-staging authorization/failure/size/type cases. Nonempty coverage of every join remains incomplete.

Signature checks are not full image decoding or malware scanning. Staged objects are not publicly exposed. Publication must add full image validation/re-encoding, approved public product_media integration, ownership checks, audit records, staging reconciliation and UI ordering/alt/preview workflows before Phase 22 completion. No claim of complete media library.

Browser status check succeeded: managed Chromium openclaw profile, running/CDP/page ready. No browser capability blocker established. Authenticated local disposable runtime fixture was not prepared and runtime workspace tests remain unexecuted, not blocked by browser tools.

Required Apple skill reads were unavailable. Some historical combined preflight reads remain truncated; exhaustive preflight is not certified. No GP_CONTEXT restoration/change performed in this pass. No production access, commits, pushes or deployment.
