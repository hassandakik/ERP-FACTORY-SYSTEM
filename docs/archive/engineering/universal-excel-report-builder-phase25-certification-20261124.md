# Universal Excel Report Builder — Phase 25 certification record

Date: 2026-11-24. Branch: feature/universal-excel-report-builder (draft PR #3438). Main at certification: 2183b7453a74e64c0015c77dfb779f69721da14a (the branch contains it; no newer main commit at the time of writing). No merge, deployment, production migration, schedule activation, real WhatsApp send, secret or private workbook in this phase.

Status: code and test certification complete on the branch, subject to the CI results recorded in the PR for the final SHA. Production integration remains blocked (see Residual blockers) and needs owner approval in Phase 26.

## Toolchain and environment

Node 24.22.2 (the PR workflow version), `npm ci` from the committed lockfile, no dependency changes. Local disposable PostgreSQL 16 (the container could not reach the PostgreSQL 18 package mirror); CI repeats every database step on PostgreSQL 18. No production or customer connection string was used.

## Defects found and fixed

1. Typecheck: 13 errors. `const fail = (): never => ...` arrow helpers do not narrow control flow; `formatWorksheet`, `qualityReconciliation` now use function declarations and `formatRuleEngine` narrows the ordered-rule operator explicitly.
2. Lint: 5 errors (control-character regexes, useless escapes, dead assignment). Control-character checks moved to `shared/reportBuilder/textSafety.ts` with code-unit comparisons that keep the same semantics (tab/LF/CR allowed in cells, lone surrogates and U+FFFE/U+FFFF rejected).
3. Formatting: 152 feature files failed the changed-file Prettier gate; formatted mechanically. `ReportLayoutEditor.tsx` then exceeded the 500-line hard cap; `SheetControls` and `BindingConfig` moved to `ReportLayoutSheetControls.tsx`.
4. UI unification ratchet: native `window.confirm` (5 sites) replaced by `confirmAction`; hand-built blob anchors (2) by `downloadBlob`; bare `<h1>` by `PageHeader`.
5. Raw SQL review gate: 28 unreviewed sites. Each received an individual source-bound allowlist entry (code-owned `MASTERS`/`RECORD_SOURCES` constants selected by validated enums, `intLiteral`-validated ids, test-generated identifiers); register regenerated. One later entry for the new database test's literal-only insert helper, matching the existing `rolledBackFactoryApp` precedent.
6. Documentation index: route count figures updated 2,469 -> 2,506 (+37 Report Builder routes).
7. Manual-input ownership (financial/data isolation). A `manual-inputs` binding carried an explicit `templateId` that nothing tied to the owning template: a duplicated template kept reading the original template's manual values, and a saved or restored definition could reference any template in the company. Now create rejects manual-input bindings, save/restore/generation require `binding.manualInputs.templateId` to equal the template, and duplicate re-points the copy at itself (the copy starts with no values, so generation fails explicitly until values are entered).
8. Security (Semgrep, blocking): AES-256-GCM decipher in the private report store and the account cursor did not pin the authentication tag length. Both now pass `authTagLength: 16` (the length already written, so existing files and cursors remain readable).

9. Translations (classified untranslated-text ratchet): 335 unique English Report Builder strings had no Arabic or French. `client/src/i18n/reportBuilderTranslations.ts` adds both, registered like the existing supplier-profit dictionary; the file name prefix `report-` stays identical because the client validates it. Translations were written in this phase and should get a native-speaker review before end-user release.
10. Formatting: Prettier was not idempotent on six server files' member chains; a second pass made them stable.
11. Offline PC sync policy (backend shards 2, 5, 7): `report_runs.claim_token` and `report_deliveries.claim_token` were flagged as secret. All 15 `report_` tables are now excluded from offline PCs by prefix (cloud-only private artifacts, worker claims, manual inputs, WhatsApp recipients).
12. God-file bound (shard 2): `AuthenticatedApp.tsx` reached 157 of 150 lines. The pilot gate moved to `client/src/app/ReportBuilderPilotRoute.tsx`; the file is at 150 with no bound change.
13. Row-level security guard (shard 4): the 15 report tables were missing from the RLS probe suite. 13 pass the standard probe; `report_account_group_members` and `report_run_sources` deliberately require both the owner and the source company in scope, so they get a dedicated two-scope probe (fail closed, owner-only by default, cross-source row only with an authorized source, no re-pointing of owner or source, no cross-company delete). Finding: in authorized-companies mode the shared `erp_company_scope_matches` policy also admits rows owned by other authorized companies, so owner-only isolation of report data relies on the services' explicit `company_id = owner` predicates, not on RLS alone.

## New executable coverage

- `tests/report-builder-sources.database.test.ts` (real migrated schema, rolled back): all 17 record sources; account picker for all 7 account kinds with search, ids and cross-company refusal; customer-linked ledger hidden and refused as an independent balance row; balances and statements for every kind; synthetic balanced vouchers prove opening + debits - credits = closing (100.25 + 40.10 - 15.05 = 125.30) and the statement closing equals the canonical balance.
- `tests/report-builder-api.database.test.ts` (real app, authentication, route-access layer, rolled back): flags off and non-listed actor -> 404; non-Developer -> 403 before the grant; strict input schemas; create/list/read/save/duplicate; stale and replayed optimistic revisions -> 409; account search; other-company search -> 403 without data; forged cursor refused; revocation by list removal (404) and by role change (403); malformed upload refused without creating a template; publication and manual generation stay closed without the validated-output flag; preview generation, preview paging and a download whose bytes hash to the recorded artifact digest.
- `tests/report-builder-template-lifecycle.test.ts`: manual-input rebinding on duplicate; foreign bindings refused on save, create and restore.
- `tests/ui/report-builder-history-panel.test.tsx`: archived download released only after digest verification; tampered bytes and hostile filenames refused; other-template rows not rendered; disabled panel makes no request.

## Local results on the candidate

| Check | Result |
| --- | --- |
| `npm run check` | 0 errors |
| `npm run lint` | 7,820 files, 0 errors, 0 warnings |
| Prettier on changed sources | clean |
| `npm run build` | passed, runtime dependency check passed |
| Report Builder Vitest (`tests/report-builder*`) | 25 files, 238 passed, 0 skipped |
| `npm run test:frontend:coverage` | 417 files, 3,704 passed, thresholds met |
| New UI suite | 4 passed |
| `npm run test:db:migrations` (with `MIGRATION_TEST_ADMIN_URL`) | 69 passed, 0 skipped (report schema RLS/immutability case executed) |
| Fresh migrate + `db:verify` | 16/16 applied, catalog unchanged |
| `npm run db:manifest:check` | baseline 9,927 and schema 10,948 objects OK |
| `verify:boot-no-ddl` | 0 DDL with Report Builder flags off and on |
| Repo audits (env docs, type escapes, doc index, write routes/evidence/validation, toolchain, scripts, UI unification, route access coverage, raw SQL, readable logging, file-line policy) | all pass |
| Semgrep (registry JS/TS/Node/secrets rules on feature paths) | 0 findings after fix |

The full backend suite (8 shards) and the remaining CI jobs are recorded from the PR's checks for the final SHA.

## Residual blockers (not completed by design; require owner decision)

- Production integration: only the explicit unrestricted Developer pilot grant exists. Broader roles, all-authorized-companies mode, recipient/audience policy, worker adapter registration, sender resolution, delivery-status reconciliation, maintenance registration and production navigation are not operational. Scheduling and delivery grants return false; no flag was enabled to pass a test.
- Private archive provisioning: persistent encrypted volume, key custody, backups, quotas and multi-instance behaviour are Phase 26 work.
- Original workbook mapping: real account identities, business definitions, exact style comparison, formula conversions, historical snapshot and user-approved differences remain private and unexecuted. No account ids, values or tolerances were invented.
- Historical capture: current operational and link states are not historical reconstructions; baseline comparison is not a ledger audit.
- Worker concurrency now has real-PostgreSQL coverage (`tests/report-builder-workers.database.test.ts`, committed synthetic fixtures, separate connections, test grant only): two concurrent enqueues create one run and a replayed stale candidate creates none; two concurrent claims yield one lease; an expired lease is reclaimed with a new token and the stale token is rejected; two concurrent delivery claims yield one attempt; a duplicated finish is fenced; an expired send lease becomes uncertain and is never resent or retried, and the crashed sender's late result is refused; an expired artifact is kept while its delivery is active and removed only after a terminal outcome (history kept); a delivery claim racing a retention sweep can never both win. Still unit-tested only: DST/month-end recurrence and catch-up edge cases, and a file-system crash between tombstone and unlink.
- The owner added `tests/report-builder-publication.database.test.ts` (ff19c8a2) for the positive publication, manual generation, original comparison and archive download journey; it passes locally on PostgreSQL 16 together with the suites above (29 files, 386 tests).

## 2026-11-25 follow-up — implementation and verification

The earlier automation-adapter blocker is superseded for the restricted pilot by the private version-pinned approval policy, real worker grants, bounded cron integration, explicitly associated sender resolution, receipt reconciliation and authorized archive maintenance now on the feature branch. Flags remain default-off. The real database automation tests exercise permission revocation. No production sender, recipient, key, volume, data or approval has been configured by this work.

The previous PR run 45574757430 passed all eight backend/database shards, frontend, build/typecheck, migrations and security, but failed the architecture, formatting and translation gates. Subsequent commits synchronized main, refactored the reported function boundaries and translated the five reported literals. Branch-only workbench 45678546318 passed focused tests and the formatter; its formatter candidate was adopted, the existing scheduler boundary was further split, and the temporary workbench removed. Final CI must pass on the exact resulting commit before certification. No test thresholds or security policies were relaxed.

Remaining deployment/acceptance gates: actual private workbook mapping and financial/visual reconciliation with the owner's authorized data; persistent encrypted volume, secret custody, capacity and backup/restore evidence; approved sender/recipient and staging runtime verification; and any broader role/navigation release beyond the Developer pilot. See [controlled rollout](../../operations/universal-excel-report-builder-rollout.md). These are not inferred complete from synthetic fixtures or code-level tests.
