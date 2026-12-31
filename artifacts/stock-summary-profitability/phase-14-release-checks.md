# Phase 14 — Full checks and release

No accounting data was changed. This phase changes no calculation.

## Checks before release

| Check | Result |
|---|---|
| `npm run preflight` | All 22 checks pass; repeated before every push |
| Calculation, route and permission tests of the report | 108 of 108 pass on PostgreSQL 16 |
| Security checks | 131 of 131 pass |
| Browser suites (languages, phones, factory, ERP, retail) | Pass |
| Figures of all 11 companies, before and after the corrections below | Identical |
| Full test suites | Run on GitHub for pull request #4503; its checks are the record |

## Corrected in this phase

- Every lookup behind a detail line now names its company, instead of relying on the identifier alone. A test covers it.
- The ledger cross-checks moved to the shared accounting folder, where sums over ledger entries belong.
- Export errors appear in the user's language.
- Movements and checks use the shared table, so they become cards on a phone.
- Five rental and Properties tests, unrelated to this report, failed on `main` at the turn of the year because they took December 2026 for today. Only the tests changed.

## AI connector

The page and its three read-only routes are recorded in the connector repository as reviewed and not available to the AI connector. The connector version checked by this repository now includes that record.

## Status of the figures

The report as a whole is **not fully verified**, and the page says so. For December 2026 only Beira and Hassan Trading agree fully with accounting. Phase 11 lists the differences of the other companies and what is needed to settle them.
