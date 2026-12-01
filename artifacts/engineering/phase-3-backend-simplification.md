# Phase 3 — Backend Route-Surface Simplification Audit

**Branch:** `audit/phase-1-engineering-baseline-20261123` — PR #3418
**Scope:** detect and classify architectural duplication before any behavior-changing route consolidation. No accounting, inventory, permission, SQL, or production changes.

## Measured from `config/route-manifest.json`

| Metric | Measured |
|---|---:|
| Registered routes | 2,469 |
| Unique HTTP method + path pairs | 2,402 |
| Repeated method + path pairs | 52 |
| Excess registrations beyond unique pairs | 67 |
| Repeated pairs with identical *textual* guard chains | 22 |
| Repeated pairs with differing textual guard chains | 30 |

**Caution:** identical textual guard chains **do not prove identical handler behavior**, particularly when handlers are shown as `<anonymous>`. Different chains may intentionally layer protections. The registered order is security-sensitive and must remain unchanged until a route-by-route contract test proves equivalence.

## High-risk repeated registrations requiring ownership review

- `DELETE /api/vouchers/:id`: six registrations, potentially layered safeguards. Must characterize exact delete, reversal, permissions, and idempotency before considering consolidation.
- `POST /api/sp/offload`: four registrations, intercompany financial effects. No removal before multi-company balance verification.
- `POST /api/factory/raw-stock/recalc/historical-replay/apply`: four registrations, potentially protective interceptors and mutating repair handlers.
- `POST /api/vouchers/payment-receipt`, `PATCH /api/vouchers/:id/payment-receipt`: three registrations each, financially sensitive.
- `GET /api/factory/daybook`, `GET /api/inventory`, `GET /api/stock-items`: two registrations each with same displayed guard chain, but actual response/precedence still unverified.

## Verified intentional-looking overlap (do not remove)

The two `GET /api/factory/daybook` registrations have **different routing responsibilities** despite identical `requireAuth > <anonymous>` manifest descriptions. `server/routes/factory/factoryDaybookPaginationRoutes.ts` explicitly calls `next()` when the request has neither pagination parameters nor `filterOptions=true`; `server/routes/factory/factoryDaybookRoutes.ts` implements the full legacy response. This is a concrete example of why textual duplication is not dead code. Any refactor must preserve both request profiles and their registration order.

## Phase 3 protections committed

- `artifacts/engineering/phase-3-route-overlap-baseline.json`: frozen explicit existing method/path overlap list.
- `scripts/audit-route-overlap.mjs`: reproducible, read-only report that fails on **new** overlapping method/path keys or an **increase** in existing overlap count. It does not rewrite the route manifest and does not touch runtime routes.
- `tests/route-overlap-baseline.test.ts`: pure unit characterization of method isolation, overlap classification, and growth rejection.

## Safe simplification standard

1. Record actual route order, handler source file, purpose, authorization policy, request/response shapes and client consumers.
2. Classify duplicates: **intentional middleware chain**, **alternative handler/fallback**, **security denial/interception**, **legacy alias**, or **unintended shadow**. Do not infer from identical guard-chain text.
3. For each proposed removal: add an authenticated before/after route test, permissions test, source-specific accounting/stock assertion where relevant, and ensure route/access manifests stay consistent.
4. Only consolidate when the tests prove *identical* observable results and denial behavior, including retry, company switch and failure paths.
5. Refactor one domain at a time. Confirm impact with `npm run audit:write-routes`, `npm run verify:route-access-coverage`, `npm run audit:write-validation`, `npm run typecheck`, test and build gates.

## Exit criteria and exclusions

The **route-overlap census and non-growth regression gate** constitute the delivered, non-invasive Phase 3 foundation. The broader original Phase 3 ambition of simplifying all backend routes/services is **not complete** merely by generating this audit. Removing handlers, merging route modules, or changing production execution without behavior proofs would be unsafe. This report explicitly separates measurement from remediation.

**Verification status:** GitHub CI outcomes on the latest branch commit must be inspected before any assertion of a green gate. No application code paths were changed in this phase.
