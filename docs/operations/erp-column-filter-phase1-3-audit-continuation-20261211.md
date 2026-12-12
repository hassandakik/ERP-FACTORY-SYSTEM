# Phase 1–3 integration continuation — 2026-12-11

Status: **not release-certified**. This checkpoint supplements the earlier audit and does not replace its evidence or change the approved exclusions. No merge into main, deployment, production configuration or production data changes were made.

## Commits in this continuation

- `1d6fc58703740d77476f610dd345044d3bdaa31a`: merge current main `d4989531e0461e2f18cb20fd31aae332acd42b51` into the integration branch; verified the two incoming files and both parents. Main was untouched.
- `e698b35380cfd576ad62ca0f181321d59184fbda`: explicit, fail-closed LAN site operator company grant; validate configuration, require canonical permission and session company match in addition to existing Admin/Owner checks, and apply to status and pause/resume. Site-wide evidence and CLI remain site-wide. Deployment approval is required before enabling the browser operator panel using the documented environment setting; no real company ID was selected.
- `be7b9fe5adcf0d28a0daddb6b5d1d55044ed0bfc`: clear site panel across company/role/permission transitions, cancel stale requests, add a UI regression case and document grant procedure.
- `7f8f01a75848fbab76ce9465d4dfdd632e784c85`: scope opening-stock group metadata by company as well as group ID, key report/debug data by company and role, suppress cached results during transitions/fetch failures, and reject mismatched item debug responses. Add database and UI regression tests.

## Remaining three historical source questions

The earlier 44-ID historical cohort had 35 source-evidenced, six previously approved exclusions, and three open questions. All three have now been investigated, but implementation and runtime certification must not be conflated with disposition.

| Historical ID / surface | Source disposition | Outstanding verification |
| --- | --- | --- |
| LAN site operator status | Fixed site-wide operational status for seven streams, not a pageable company report. Explicit site-wide authority now enforced at HTTP boundary; do not narrow handover totals to one company or grant site control to an arbitrary company admin. | Owner review and explicit deployment grant, real HTTP/database authorization tests, UI stale-response test, and correct site-wide totals. |
| c101ae858701bb — loading/proforma comparison | Current-order capacity/shortage/extra-article operational view, with structural extra-heading row and independently accounted sibling consumption. Server capacity endpoint company scoped; preserve the complete actionable comparison and its totals. | Phase 8: separate read-only inspection view for filterable eligible columns, never hide shortages or change scanning/validation/finalization. Verify scope, identity, complete data, mobile and totals. |
| 194d1d7993cef6 — loaded-bale grouped rows | Authorized order's complete child rows, grouped by bale identity; operational state must not depend on filtered subset. | Phase 8: separate read-only inspection view; scanning, undo, finalization and original totals unchanged. Test group/child identity, complete dataset, company/role access and mobile. |

No new permanent exclusion was made. The proposed inspection-only approach is a design decision for review, not a claim that the two Phase 8 UIs are already implemented. The original full audit remains open pending end-to-end evidence.

## Verification performed

- GitHub commit ancestry/diff and branch updates verified, using expected-head leases and no force.
- Exact committed `server/edge/siteOperatorScope.mjs` blob `b57b491af7560e8e9c0d3971797da5a6b1fc246d` independently hash-verified and tested locally with Node: **30/30 isolated assertions passed** (five valid/unset cases, thirteen invalid settings, twelve scope-match/denial cases).
- Earlier 73 isolated assertions remain historical evidence only; they were not rerun against this head.
- New HTTP/database and UI tests were added but not executed. Source review of Phase 3 wiring did not certify all columns or real dataset behavior.
- At code head `7f8f01a75848fbab76ce9465d4dfdd632e784c85`, compare against main showed 55 ahead and zero behind.

## Release gates still outstanding

1. Obtain a runnable checkout with the dependencies and disposable test DB. Local git network/DNS failed; GitHub file API can read/write source but cannot execute the application. No authorized remote runner was available; no CI was explicitly dispatched.
2. Full typecheck/build and applicable lint/test suites, including the newly added regressions; verify against exact integration head.
3. Complete Phase 3 per-column/filter behavior verification (26 eligible surfaces), including desktop/mobile, text/numeric/date/null values, compound filters, tenant/role isolation, pagination, sorting, unchanged report totals and exports.
4. Validate the LAN grant and all denial paths, including session switch, revoked role and malformed configuration; obtain owner approval before setting any site operator company.
5. Record evidence and resolve issues #3815, #3822 and #3831 only when their acceptance criteria pass. Phase 4 remains separate; Phase 8 implementation follows its own scope.

The previous and current isolated assertion runs are not a substitute for these gates.
