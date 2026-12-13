# Phase 21–28 acceptance checkpoint (2026-12-12)

This is an incomplete engineering checkpoint, not client acceptance or release approval.

- [x] Initial TypeScript failures repaired; rerun passes.
- [x] ESLint errors repaired without changing or disabling rules. Warnings remain.
- [x] Categories/inventory reuse the authorized existing record-management workflows rather than invalid invented database schemas; original prototypes retained.
- [x] Overview reuses existing schema-aware dashboard rather than incorrect completed-order revenue calculations.
- [x] Product editor requires admin authorization and uses existing catalog mutations.
- [x] Purchase-control prototype no longer fabricates variant IDs, reports success before completion, or offers a nonfunctional restock form. Uses MMK and caller-provided variant.
- [x] 71 automated tests pass, including three new source-contract regression checks. Contract checks are not browser interaction tests.
- [ ] Full roadmap implementation for phases 21–28.
- [ ] Product media persistence/API integration, private staging, upload validation, authorization and cleanup tests.
- [ ] Complete bounded documentation/skill preflight.
- [ ] Server-side table pagination/search/sort, expanded verified metrics.
- [ ] Integrated product variant selection/gallery, storefront improvements, structured CMS workflows, account/passport and commerce acceptance.
- [ ] Browser responsive/accessibility and performance measurements.
- [ ] Fresh migration replay, runtime preview, production-config dry run.
- [ ] Independent review and human/client acceptance.

Evidence: `validation/resume2-{lint,typecheck,tests,build}.txt`. Earlier OpenNext pass applies to the previous checkpoint only.
No production operations, commits, pushes or deployment performed.

## Phase 21 query/metric checkpoint
- [x] Server-side search across full datasets, 25-row pages, stable primary-field/ID sort.
- [x] Server-side visibility filter for Products/Inventory/Categories.
- [x] Actual verified receipt/paid order metrics; pending deposits not inflated to full order value.
- [x] Failed confirmation emails, unexpired pending transfers, audit summaries.
- [x] Behavioral SQLite tests for query bounds/injection/wildcards, paging, filtering and cash accounting; existing super-admin denial test retained.
- [ ] All-column sorting, other server filters/date controls, NFC metrics and complete workspace/browser acceptance.
Evidence: validation/phase21-*.txt. Required Apple skills unavailable; exhaustive preflight remains uncertified due to truncated historical reads. No Phase 21 completion or release signoff implied.

## Review remediation
- [x] Explicit queries replace LIMIT interception; global stock/campaign filters share count predicates.
- [x] Approved-payment terminology includes deposit explanation; receipt review date filters; recorded NFC readiness with unverified disclaimer.
- [x] Private media staging API + product editor form and mocked tests; additive migration replayed locally.
- [ ] Full Phase21 runtime validation and complete preflight.
- [ ] Phase22 publication/image decoding, public media integration, audit/reconciliation, ordering/alt/preview workflows.
See REMEDIATION_CHECKPOINT.md for actual evidence and limitations. Browser capability check passed; runtime tests are not yet executed.
