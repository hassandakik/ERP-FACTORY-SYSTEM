# ERP and Factory UI unification completion record

**Status:** All eleven phases are implemented and verified. Pull request #3585 tracks the single integration into `main`; refer to it for the current merge status and resulting commit.

The user authorized all eleven phases on `feature/ui-unification-all-phases-20261202` and one merge after the combined work is complete. The starting main revision was `357d2f11d69d574924ad7bebdd3bb0f087a271b4`. Published source checkpoint `6d63d8e0712554f857738782c165d83141e0f73a` includes the final incoming main checkpoint `af0edda79a80dbefcea4a9559d1ffdc0d8103165` as its second parent. The local integration revision `ed03ea25e82db38b61e8ac8330585172b6c05501` has the same tree `084f70d720f2cc32823964c94b2aa10956c8b6b0`. The earlier full frontend and 56-case browser checkpoint is local `53f0118be39bb452a296c1baa2992f80be289575`, published as `568d0b9cbb6dae8314204755613fc5fabae15d4e`. The last incoming main change is confined to eleven V5 allocation files, with no overlap with the unification changes. The pull request records the current branch head and merge status. Documentation-only commits after this source checkpoint do not change the tested application. [Follow-up plan and finding register](../superpowers/plans/2026-12-02-erp-factory-ui-unification.md#audit-coverage-register) · [Final application source](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/commit/6d63d8e0712554f857738782c165d83141e0f73a) · [Pull request #3585](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/pull/3585)

## Implemented phases

| Phase | Outcome |
|---|---|
| 1. Data states | Shared loading, empty and retry states distinguish valid empty responses from failed reads. Agent Ledger withholds balances after a required source fails, and Stock OTW waits for a complete snapshot. |
| 2. Access states | Factory hubs and Accounts wait for a successful current-company grant. Pending and failed reads retain the requested deep link. Confirmed restrictions use the shared restricted state. |
| 3. Exports and print | Shared export controls retain filtered, full and monthly variants. Authenticated PDF downloads preserve scope and report failures. Offline PDF gives the connection message. Invoice Loading PDFs preserve multilingual text through embedded fonts. |
| 4. Navigation | Standalone tabs own `tab`. Tracking and Factory Overview use `section` for the hub and `tab` for the selected child. Legacy URLs and Back/Forward still resolve. Dispatch management tabs are keyboard-operable. |
| 5. Filters and pagination | Shared search, select, periods and pagers retain the existing date defaults, bounds and sentinels. Filter changes reset an invalid page, and saved date ranges retain their original dates. |
| 6. Tables and values | Rental desktops share table primitives and phones retain cards. Numeric cells align consistently. Master Bales, REF SAC and linked intercompany views preserve precision, recorded currencies, status meanings and existing visibility. |
| 7. Headers and wording | `PageHeader` establishes the hierarchy. Parties starts with Suppliers where permitted and preserves direct links. Ordinary actions share wording and specialized operations retain their own labels. |
| 8. Confirmations and accessibility | Agent removal confirms the unpin, and Daybook and rentals use the shared dialog with their original operation guards. Daybook chips are keyboard-operable, and Detailed and Condensed expose the pressed state. |
| 9. Developer screens | The accounting dashboard, consolidation and rollout share tabs and controls while retaining developer-only access. Excel Appearance isolates drafts by company and restores saved values on Discard. |
| 10. Regression prevention | The normal frontend command discovers the focused tests. Baseline regeneration refuses per-file growth and records the two removed hand-built USD patterns. The tracked Chromium harness runs in the existing Mobile Responsiveness job. |
| 11. Integration and acceptance | Every finding is reconciled in the register. Full frontend, affected backend, browser, type, lint, build and static-policy evidence is recorded below, including the preserved incoming-main changes and the separate remote-CI limitation. |

## Corrections from the final review

- Containers and Stock OTW workbooks enforce the active company's effective-role cost restrictions across headers, filtered rows, detail sheets, subtotals and totals. A pending, failed or mismatched client grant withholds cost information. Full Containers workbooks independently apply the existing authenticated policy before the server generates an attachment. A failed policy lookup returns an error. Parsed-workbook tests verify permitted amounts, quantity-only restricted workbooks, dates, filters, company transitions and response behavior. The final focused export, search and report commands passed 54 frontend and 30 backend cases at the correction checkpoint.
- The shared search clear button stays aligned with its input and magnifier. Chromium measured the placement at both widths and checked that Enter clears the field and restores focus.
- The Excel Appearance live preview uses the workbook palette. On phone and desktop in both themes, the saved Navy stripe and header measured 11.76:1 and 13.10:1 contrast. The draft Slate stripe and pale custom header measured 14.03:1 and 12.90:1. Discard restored the saved brand and palette with zero appearance API writes.
- The developer dashboard checkbox and its label stay side by side at 390 px. Chromium verified the layout in both themes and exercised Space to enable the comparison read and return the checkbox to its unchecked state.

## Integration evidence

### Local repository gates

| Gate | Verified checkpoint | Result |
|---|---|---|
| TypeScript | `ed03ea2` / published `6d63d8e0` | The full project check passed after the final main integration. The native compiler uses `--singleThreaded` with the same project and checks to fit local memory. |
| Lint | Full application `523ea8b`, fixture repair `53f0118`, latest-main scope `ed03ea2` | Full lint passed on 8,244 files with zero errors or warnings. The final fixture and all eleven latest incoming files also passed scoped lint. |
| Full frontend suite | Final `ed03ea2` / published `6d63d8e0` | 524 suites passed; 4,362 tests passed and one expected-failure accessibility-harness self-test behaved correctly. The command exited zero. The self-test intentionally renders an image without alternative text to prove the harness rejects a violation. |
| Latest-main V5 integration | `ed03ea2` / published `6d63d8e0` | 36 frontend tests across five affected pagination, export-parity, teardown and mobile suites passed. All thirteen focused backend cases passed, including six actual database route reads/pagination cases. These focused checks cover the eleven additional main files; the full frontend suite also passed again on this final revision. |
| Production build | `ed03ea2` / published `6d63d8e0` | `npm run build` passed. Server bundle, public client assets and runtime dependencies passed production artifact verification. |
| UI ratchet | `ed03ea2` / published `6d63d8e0` | Passed across 3,863 files: 0 native confirms, 17 raw exports, 18 bare titles, 3 local-tab patterns and 98 hand-built USD patterns. No cap increased. |
| Source-size policy | `ed03ea2` / published `6d63d8e0` | 8,059 application files: 8,051 at or below 300 lines, eight warnings in the 301–500 range, zero above 500 and zero violations. The authentic frozen baseline and actual incoming-main comparison were used. |
| Changed-file formatting | `ed03ea2` / published `6d63d8e0` | The repository's changed-file Prettier gate passed against incoming main `af0edda7`. |
| CI and source-policy helper tests | Reviewed implementation checkpoints | 269 helper tests passed. |

The three integration fixture repairs preserve the pressing scanner's real duplicate classifier, follow the centralized company-scoped cost-grant hook, and match incoming main's first native-EUR-advance policy. They do not alter application code. Independent tree comparison verified the first 81 incoming-main paths and all 192 prior UI feature paths without integration loss. The final eleven V5 paths also matched the authentic incoming commit exactly and had no overlap with the UI work.

### Browser, database and exports

| Evidence | Tested revision | Result |
|---|---|---|
| Tracked Chromium matrix | `53f0118` | 24 of 24 passed. ERP Parties, Daybook and nested Tracking plus Factory Parties retry and restriction and Master Bales pagination. Widths 390 and 1440 in light and dark. |
| Populated Chromium probe | `53f0118` | 16 of 16 passed. ERP and Factory rental rows and cards plus populated REF SAC reports with and without price access. Values, status and column visibility were checked at both widths and themes. |
| Developer Chromium probe | `53f0118` | 16 of 16 passed after one unchanged single-case retry. Dashboard, consolidation, rollout and Excel Appearance at both widths and themes. Captured the checkbox geometry and the actual rendered preview colors. |
| Local PostgreSQL | Integrated application `523ea8b` | 49 of 49 passed across seven suites against PostgreSQL 18.6. Four WhatsApp rules, eight fast sends, six customer-proforma authorization/export cases, seven loading PDFs, six permanent-delete cases, twelve FX-wallet cases and six historical-replay cases. Migrations through `0028` and schema verification passed; the disposable cluster was stopped and removed. Later changes do not affect these route implementations or their test files. |
| PDF and desktop packaging | Reviewed Phase 3 checkpoints and local PostgreSQL | Actual PDF bytes, permissions, empty and failure handling, Unicode scripts and glyph layout verified. The packaged font was checked from the staged desktop server directory. Native installer signing and packaging follow the release process. |

The 56-scenario checkpoint used Chromium `153.0.8010.0`, loopback Vite preview and synthetic reads on `53f0118`. All 553 built assets retained the same sorted path-and-SHA256 digest, `fefc0ff4c1a42bd385e95bb3a8d0a0f916ccca9f9d446e44e5bd7ad29ac1f92e`. The first run passed 55 cases. The 390px dark Excel case timed out after Puppeteer entered an incomplete custom accent; an isolated retry passed with the same interactions, waits and assertions. The original failure, retry screenshots and unchanged asset hashes were retained in the local evidence.

After the final incoming-main correction, the tracked matrix ran again on `ed03ea2` and passed **24 of 24**, with one screenshot per case. All 553 assets matched before and after. The entry was `assets/index-DnqsnnPg.js` with SHA-256 `db8a7a1bc84ce6be886b9961e478358e4cc9f46e6bf25a4096e57b97ad81a764`; the aggregate digest was `ee2b6fa09250e9b472b2df98aa52ddc7212f201365e4ad6f12a2f573cf456acd`. The populated and developer scenario results retain their exact earlier checkpoint; the latest eleven incoming files do not change those audited surfaces.

### GitHub checks and merge

GitHub Actions returned `startup_failure` before creating jobs on the original PR and successive source checkpoints, including the final application-source run. No remote CI pass is claimed. Local commands, real-database checks and Chromium acceptance are recorded separately. The observed main branch had required status checks disabled and no required contexts; the normal pull-request merge uses GitHub's own enforcement. [Final source run](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/actions/runs/46852078483) · [Earlier zero-job run](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/actions/runs/46850873162) · [Merge record](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/pull/3585)

## Retained exceptions

Scanner input and kiosk controls keep their workflows. Label and dedicated print layouts keep their dimensions and content. Normal form date fields still represent business dates, and documented phone header variants keep their shell controls. The V5 allocation workbook remains under its styling-parity exception. Existing links, permission keys, currency precision and operation-specific warnings remain part of their documented contracts. [UI standards and exceptions](plan.md#regression-coverage-and-retained-exceptions) · [November close-out](closeout.md)

Acceptance interactions used synthetic browser fixtures and disposable local database records. Live deployment and signed native installers receive their verification during the release process.

## Executor decisions

These decisions carry forward the phase execution record, in its original order. The last decision also covers later incoming main commits incorporated during final verification.

| Decision | Cost if the assumption were wrong |
|---|---|
| Use an isolated checkout and the single unified branch already authorized by the user. | An incorrect isolation assumption could mix unrelated work. |
| Treat the plan's Phase headings as its task boundaries. | A mistaken boundary could omit a planned task. |
| Run independent work in parallel and serialize shared-file edits. | An incorrect ownership assumption could cause an integration conflict. |
| Keep runtime verification and the main merge within the completion criteria. | An unavailable verification environment could delay completion. |
| Verify desktop font staging and rendering locally; keep signed Windows and macOS installer qualification in the release process. | An installer-specific packaging defect could remain until release qualification. |
| Use synthetic records and a disposable local database for acceptance. | Production-specific configuration behavior remains outside this evidence. |
| Retain scanner/kiosk controls, print and label layouts, business-date fields and V5 workbook styling exceptions. | A specialized surface could retain an inconsistency outside the audit. |
| Keep retired V2/V3 pages retired and retain the already-correct theme-toggle label. | An undiscovered live dependency on an archived surface would need a separate repair. |
| Enforce cost redaction in every migrated workbook variant and the full server endpoint. | A separate API or unrelated report needs its own permission review. |
| Preserve incoming main business changes and verify their integration. | Defects specific to that independent work may still require its owning review. |
