# ERP column filtering correction pass, 2026-12-11

## Approved workflow exclusions
The project owner approved finalizing the six proposed workflow exclusions (priority 5). These exclusions apply to the named interactive surfaces only. No read-only history, separate report, or audit projection is excluded by implication. Existing posting, editing, selection, approvals and payroll behavior must be preserved.

| Audit ID | Surface | Reason |
| --- | --- | --- |
| 89bed0a13c8e9c | StockTransferOrderMatrix | Operational source and destination selection, not a report |
| 75e98282b42810 | StockTransferOrder RevisionDialog | Full pending revision confirmation must remain visible |
| 3d858758acd0d8 | FactoryAttendanceCardSectionContent | Editable daily attendance sheet |
| 92f1fc2f5adc64 | PressingHourlyTargetsTable | Editable hour-by-worker target matrix |
| 699c01a8790618 | ProductionBonusWeeklyPreviewTable | Approval evidence and complete selected payout preview |
| 45db1772f57d4f | ProductionBonusWeeklySheet | Live payment selection, linked workers, correction and reversal |

## Branch status
Corrections are isolated on feature/filter-verification-corrections-20261211. No merge, deployment or production data changes have been authorized or performed. Source changes still require integration, full typecheck, build, role/tenant tests and browser/database regression tests.

- The five named open defects (003, 004, 005, 008, 009) have source corrections; 001, 002, 006 on the older filtering branches must be integrated separately.
- The Retail stock-count scope correction (007) is carried on this branch, as are scoped Retail sales history and product-price facets, chatbot directory and country activity fixes.
- Import-cycle detailed views use the existing Admin-only audit endpoint. Net-profit statement JSON reuses the existing workbook valuation/calculation under active-company authorization.
- Stock-flow partial results are labeled, not certified as complete. Agents reject known partial/unrecognized response shapes. Dashboard largest-account lists are explicitly samples. Return history is explicitly limited. Pressing remains server-paged. Bonus current-rate lookup is independent of capped history. Worker deductions load bounded, checked pages before computing totals.
- Priority 1: source corrections for all eight remaining authorization audit items have been committed. See the dedicated verification record below. Runtime certification remains open.
- Priority 4: complete-history source implementation for six report areas and shared concurrent paging validation is committed. Capacity, integration, and deployment qualifications are recorded below.

## Priority 1 authorization verification — source implementation

| Audit ID | Surface | Source disposition |
| --- | --- | --- |
| 7957ae12874d96 | StockItemVouchers | Active company ownership, complete company scope and financial-field grants |
| 3e783be6dafea4 | SalesReportBySaleView | Canonical company and assigned-location filter before rows, amounts or totals |
| 07a06b64b368aa | SalesReportItemsView | Same authorized dataset boundary; cross-company analytics checks target company permissions |
| 548756b9a61c94 | StockTransferOrder RevisionHistoryPanel | Read only complete revisions visible to the receiving or all originating locations |
| 6a6917b31bde12 | StockTransferOrder monthly location summary | Company and stock/location ownership, assigned location and field grants |
| 476c181c91b3f9 | StockTransferOrder monthly location detail | Same protected read boundary; POS cost permission redaction preserved |
| 880838864732f5 | MixBatchRecordedDetailsDialog | Recorded costs and cost-derived indicators redacted before returning source/batch rows; restricted editor becomes read-only |
| cc4f8dc55bf03b | FactoryInvoicing ComparisonTable | Server-side authorized comparison profile, full company scope, document/catalog price grants, hidden flags and matching company identity |

ERP authorization commit: 0eadba73f1739ce595b5f4af9435e3b59caf911a. Factory authorization commit: b2b0faf5b428441efa771eb63ce40c93f0c0dc00. The country activity follow-up checks analytics permissions for each included company, excludes assigned-location roles from company-wide aggregates, and explicitly scopes the aggregate database reads. Chatbot and Retail scope corrections from the previous correction pass remain in place.

Validation performed: strict isolated TypeScript compilation of both pure policy modules, verified against Git blob IDs 88596e6a23bd80274aefa19343da9431a188eb43 and 48ce5b828f9f2b6c042bca0321ac6732a5d342fe; 38/38 local Node assertions passed. Vitest policy tests and comparison-page regressions are committed, but the repository-level suites have not been executed here. No full repository checkout/dependencies or running test database were available. No production data changes, branch merges or deployment performed.

Release requirements: run all existing authorization, HTTP route, role/location, company-switch/cache, restricted export and Factory workflow tests on the integrated branch; verify denied users cannot obtain cost-derived facets or aggregates, permitted users retain exact totals and edit/posting workflows are unchanged. Verify performance after excluding sensitive reads from the server microcache. Reconcile the existing OTW tracking financial-field discrepancy (20 fields in the main-derived contract versus 16 in the older filtering branch) during integration; require a dedicated permission decision before financial facets are enabled. Priority 1 is source-addressed, not runtime-certified. Priority 4 status is recorded below.

## Priority 4 — complete historical dataset coverage (source implementation)

| Outstanding area | Source disposition | Implementation commit |
| --- | --- | --- |
| Stock Flow | Complete authorized sections and totals; export uses loaded snapshot | d5ce755 |
| Agent Ledger | Opening balance, posted transactions and historical references from one read snapshot | 3d003aa |
| Finalized returns | Complete grouped history, search, page controls and matching export | d5ce755 |
| Pressing | Mode-specific Excel-style headers, server filtering/sorting before page transfer, same-result export | 58a0de3 |
| Bonus rate history | Separate complete searchable history without changing current settings or paid claims | d31f57b |
| Worker deductions | Complete same-company history replaces the former 10,000-row client ceiling | d5ce755 |
| Concurrent paging | Signed scope-bound immutable snapshots, strict count, offset, token, duplicate and company validation | d5ce755 |

The shared reader uses a repeatable-read read-only transaction while materializing each authorized snapshot. No database transaction is retained between HTTP page requests. All six readers retain authorization checks for each request. Affected report exports use the corresponding complete data rather than silently exporting a capped prefix.

Validation executed locally: 27/27 isolated Node assertions passed against the exact committed snapshot/cursor/validator blobs (3ea47bfdc2653e2e39e7e17dd395d8572e519915, 1e48477f42ef53f69fd1f44a5a9163adc4d57de6, 72a955c48c6faf016d5d6561ae958d4bd29c907a). Includes a 25,017-row transfer, source changes after snapshot creation, malformed and cross-scope tokens, changed count, missing or duplicate rows, empty results and capacity refusal. Strict isolated TypeScript compilation of the client page validator passed. The repository regression test is supplied for the integration suite; it has not been executed using the full repository test runner here.

Capacity is explicit: at most 250,000 rows and 64 MiB serialized data per snapshot, 128 MiB serialized retained data across at most 24 snapshots per process, two-minute idle expiry. These are not unlimited history or a measurement of actual heap usage. Out-of-capacity requests must fail visibly; expiry or instance loss requires a fresh snapshot. Multi-instance affinity or shared snapshot storage, oversized server-paged/streamed reports, query cost, heap usage, export resource limits, restricted-user access, concurrent database changes and existing payment/stock workflows must be verified before production. No application build, PostgreSQL integration suite, browser suite, deployment or production mutation was performed in this pass. Priority 4 is source-addressed within these safeguards, not production-certified.

### Priority 4 follow-up verification

- 26e8625: two concurrent snapshot builds per process at most; overflow returns 429 with Retry-After. Client refuses oversized pages and checks cancellation after JSON decode. Stock Flow hides invalid totals and blocks printing/export until complete. Both deduction tables render pages of at most 100 rows while calculations and the existing Factory export retain all matched rows.
- ff8ab83: pressing exports validate row identity, scope, count and cutoff even in the legacy fallback; the screen exports its existing complete result. Regression fixtures updated for the new pressing snapshot and category-history contracts. New tests cover full-dataset pressing filter and facet behavior, literal equality, blanks, mode allowlists and Beirut times.
- Latest isolated regression run: 32/32 passed against the exact blobs b63644401a0eee33eead57a6a371a59dcb9f76a9 (server snapshot), 29df9010d33cb53196d31d7622e79a54582f73f1 (client validator), and 1e48477f42ef53f69fd1f44a5a9163adc4d57de6 (cursor). This supersedes the earlier 27/27 isolated run. The new checks cover oversized response payloads, concurrent preparation admission, and capacity release on both success and failure. The repository-level UI/DB fixtures are committed but not executed here.
- Agent Ledger UI fixtures now provide the transactions and opening metadata in one response; failed replacement snapshots must not show prior totals. Stock Flow database test exercises the complete-history path and location-filtered sections independently of page size.

The old seven dataset implementation gaps are addressed for authorized datasets within the documented capacity. Large reports over that capacity still require a genuinely server-paged/streamed path, or narrower report criteria; retained memory, deployment affinity and live database consistency remain release gates. Existing accounting, payroll and stock mutations have not been invoked. Do not treat isolated checks as a full build, browser run or deployment certification.
