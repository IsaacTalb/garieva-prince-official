# Implementation roadmap and validation — Phase 19

Task GP-P19-001. Audit deliverables independently reviewed through existing main-agent access: pass with minor documentation corrections, now applied. PRISM specialist tools were unavailable; this was not a PRISM run. Only Phase 19 executed.

## Ordered next work (requires separate phase authorization)

1. Phase 20: consolidate tokens and duplicated cascade; scope glass to chrome, validate opaque fallback/contrast/focus, retain existing components. No new renderer without source/license/bundle review.
2. Phase 21: extend existing admin navigation rather than rebuild; server pagination/search is the highest operational gap. Define metrics precisely (current upcoming count uses scheduled/active status, not a date predicate).
3. Phase 22: connect existing product_media/R2 to catalog, build safe media workflow and product editor. Preserve physical IDs, stock isolation and private documents.
4. Phase 23: unified variant state, image gallery and accessible mobile purchase controls.
5. Phase 24: photography-led storefront; explicitly scope archive and remove misleading proposed-feature navigation as approved.
6. Phase 25: structured CMS/revision/bulk operations only after server validation and audit design.
7. Phase 26: account/passport UX with real verification status and ownership privacy.
8. Phase 27: checkout/payment clarity with existing atomic protections retained.
9. Phase 28: full representative-data/browser/accessibility/performance/security regression and human release gates.

## Validation run 2026-12-12

- npm run lint: exit 0; 15 warnings, zero errors.
- npm run typecheck: exit 0.
- npm test: exit 0; 68 passed, 0 failed, 0 skipped, 0 cancelled, 8 suites; reported duration 1410.5975 ms. Includes replay of all 19 migrations into disposable SQL.js and commerce/auth/ownership/media regressions.
- npm run build: exit 0.
- npx --no-install opennextjs-cloudflare build: exit 0, Worker generated.
- npx --no-install wrangler deploy --dry-run --env production: exit 0; packaging only, no deploy.
- Logs: `$env:TEMP\gp19-{lint,types,test,build,open,dry}.log` (outside the repository). These are temporary evidence, not committed artifacts.
- Host Node v26.13.0 is outside package engines >=22 <25 and README Node 24 recommendation. Passing results do not certify supported-Node reproducibility. Re-run under already-approved Node 24 environment before release; no installation performed.
- Initial build wrapper aborted on PowerShell NativeCommandError for Next middleware deprecation warning. Retried using cmd output redirection; actual builds passed. Migrate middleware convention only in an authorized code phase.
- .env.local temporarily moved outside checkout during build and restored in finally; no values printed. Existing GP_CONTEXT.md SHA256 stayed 5C46DFF5D648F76FFCEC5260CB4C6F5B37F3CBFA133B729C19A2868173558C2C.

## Local browser baseline and limitations

Disposable empty SQL.js database created from all migrations in `$env:TEMP\gp19-disposable.db`; no production data. Next production server on loopback port 3199. First server attempt collided with OpenNext rebuilding .next and reported no production build; after build completion it started successfully. Managed Chromium rendered homepage empty-catalog state and captured full-page screenshots at 390, 768, 1024, 1440 and 1920 viewport widths (OpenClaw outbound media). At 390 innerWidth, document scrollWidth was 375 (no horizontal overflow). Single local navigation DOMContentLoaded was 241.6 ms; this is not LCP, INP, CLS or production performance, and there is no before/after redesign because no UI changed.

Authenticated populated admin, customer workflows, product gallery, keyboard/screen-reader/contrast and financial runtime interactions were not exercised. Screenshots of the empty homepage do not establish full responsive acceptance. SKYLRK reference rendered successfully and its snapshot is summarized in DESIGN_DIRECTION. No compatibility claims for Safari, Firefox or actual phones. WSL reports not installed. Worker preview was not run; historical Windows ChunkLoadError was not reproduced and is not asserted as a current failure. No production service or email validation.

Independent source/document review completed; external-reference observations and browser captures were not independently reproduced. Remaining runtime/release gates: supported Node 24 rerun, populated disposable fixtures and full viewport/interaction audit, local Worker preview on an approved supported environment. Release/live verification remains a separate authorization boundary. No migrations or application code changed; no commits, push or deployment.
