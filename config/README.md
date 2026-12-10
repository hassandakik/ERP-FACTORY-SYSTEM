# config/

Repository-level guard configuration: the manifests, policies, floors and
ratchet baselines that tests, audits and CI enforce. Every file here, and every
section of `ratchets.json`, is listed below with what it is and the condition
under which it can be removed. `tests/config-readme.test.ts` fails when a file
or section is added without a row here, or a row has no removal condition.

What does not belong here:

- **Test snapshots** regenerated with `UPDATE_*=1` live in `tests/snapshots/`.
- **Data owned by one runtime module** lives beside that module (for example
  `shared/permissions-v2-page-catalog.json`).
- **A ratchet that reaches zero** is deleted and replaced by a plain rule (an
  ESLint error or a test asserting zero), not kept at zero.
- **Data read by one script** (and that script's own test) lives beside that
  script in `scripts/`, for example `scripts/write-validation-tiers.json`.
- **Reviewed exceptions to a ratchet** are a section of `ratchets.json`, not a
  file of their own.

The directory is held under ten files. Before adding one, fold it into
`ratchets.json` or move it beside its only reader.

## Files

| File | What it is | Removal condition |
| --- | --- | --- |
| `architecture-regression.json` | Focused behavioural regression manifest for architecture refactors: suites per business domain, the frozen baseline commit and the protected golden artifacts (`scripts/run-architecture-regression.mjs`). | When the architecture optimization program no longer refactors sensitive code. |
| `coverage-thresholds.json` | Backend and frontend coverage floors, read by `vitest.config.ts`, `vitest.config.frontend.ts` and `scripts/audit-coverage-ratchet.mjs`. | When coverage is no longer enforced by Vitest. |
| `doc-index.json` | Reference/record classification of every doc under `docs/`, and the figures in docs that are bound to a live value (`npm run audit:doc-index`). | When `docs/` is no longer audited. |
| `mutation-testing.json` | Stryker's mutate list, the tests that must notice mutants, and per-file mutation-score floors (`npm run test:mutation`). | When mutation testing is retired. |
| `pc-sync-table-policy.json` | Which rows of each table a PC may hold in full offline mode; read at runtime by `server/offline/pcSync/tablePolicy.mjs` and the change-feed installer, and audited against the live schema. | When full offline (PC sync) mode is removed. |
| `pr-protection-policy.json` | Required status checks for `main` and the workflow that produces each (`scripts/verify-pr-protection-policy.mjs`). | When branch protection is managed as code somewhere else. |
| `ratchets.json` | Every active one-way ratchet, one section per rule (table below). Read and written only through `scripts/lib/ratchets.mjs`; `npm run audit:ratchets` runs them all. | When every section has reached zero and been replaced by a plain rule. |
| `route-access-manifest.json` | The access rule for every registered Express route, enforced at runtime by `server/security/access/manifestAccessBoundary.ts` and kept complete by `tests/route-access-manifest.test.ts`. | When route access is declared at registration instead of in a manifest. |
| `route-manifest.json` | Ordered snapshot of every registered route and middleware mount; `tests/route-manifest.test.ts` fails on any unreviewed change. | When routes are registered declaratively, so the list is generated rather than snapshotted. |

## Sections of ratchets.json

Each section is the baseline of one ratchet. Numbers may only move in the
tightening direction. Run one with its npm alias or all of them with
`npm run audit:ratchets`.

| Section | What it guards | Removal condition |
| --- | --- | --- |
| `architecture-exceptions` | Reviewed exceptions to the architectural debt no-growth gate (`scripts/audit-architecture-ratchet.mjs`): one file and one metric per entry, with justification, owner, a different reviewer and an expiry within 180 days. | When the architecture ratchet is retired or no exception remains possible. |
| `api-smoke-baseline` | GET endpoints allowed to answer 5xx in the smoke sweep (`npm run test:smoke-sweep`). | When `knownFailing` is empty: replace it with an assertion that no swept endpoint returns 5xx. |
| `ci-ratchet-allowances` | Exact, reviewed deltas on the god-file, route-manifest and source-text ratchets. | When every allowance has been repaid and the lists are empty. |
| `code-line-policy` | The 300-line warning / 500-line cap, with legacy oversized files frozen at their reference-commit size (`node scripts/audit-file-lines.mjs`). | When no application file is above 500 lines: the cap becomes a plain rule. |
| `code-shape-ratchet` | Per-file counts and maxima of functions over 120 lines, functions over cyclomatic complexity 20, JSX elements with more than 15 props and hooks returning more than 25 keys (`npm run audit:code-shape`); new files must have none. | When every baseline entry is gone: the thresholds become plain rules. |
| `company-scope-review` | Data queries reviewed as safe without a company filter (`npm run audit:company-scope`). | When `reviews` is empty. |
| `god-file-boundaries` | Line caps and forbidden patterns for the composition files, retired registries, and the repository scan (`npm run audit:god-files`). | When the bounded files' limits are expressed as lint rules and `grandfathered` stays empty. |
| `i18n-audit-policy` | How the untranslated-text audit classifies candidate literals; its digest is pinned by `i18n-phase14-baseline`. | With the last i18n ratchet. |
| `i18n-raw-literals` | Per-module counts of English interface literals still written in client source (JSX text, placeholder/title/aria-label/alt/label/description props, toast title/description) instead of keyed `t()` calls (`npm run audit:i18n-raw-literals`); `scripts/codemods/i18n-literals-to-keys.mjs` converts a module. | When every module is at zero: the DOM translator (`ApplicationInterfaceTranslator`) can be deleted. |
| `i18n-phase14-baseline` | Per-module ceilings on actionable untranslated literals (`node scripts/audit-i18n.mjs`). | When every module is at zero: replace it with a zero rule. |
| `i18n-phase9-final-release` | Phase 9 release caps, still checked by the manual release-verification workflow (`node scripts/verify-final-i18n-baseline.mjs`). | When `i18n-phase14-baseline` is at zero in every module, which satisfies every Phase 9 cap. |
| `rtl-physical-utilities` | Per-module counts of physical left/right Tailwind utilities (`ml-`, `pr-`, `left-`, `text-right`, `border-l`, `rounded-r` ...) in client source (`npm run audit:rtl-physical-utilities`); `scripts/codemods/rtl-logical-utilities.mjs` converts them to logical ones. | When the remaining deliberate cases are expressed with `rtl:`/`ltr:` variants and the count is zero. |
| `runtime-only-tables` | Tables the migrations create but `shared/schema` does not declare. | When `tables` is empty. |
| `source-text-assertion-baseline` | Tests that assert on literal source text (`npm run audit:source-text-assertions`). | When `sourceCoupledTests` is empty. |
| `local-formatter-ratchet` | Per-file counts of number/date formatting calls outside `client/src/lib/format` (`Intl.NumberFormat`/`DateTimeFormat`, `toLocaleString`/`DateString`/`TimeString`, date-fns `format`) (`npm run audit:local-formatters`). | When every baseline count is zero. |
| `balance-recompute-ratchet` | Per-file counts of SQL `SUM`s over voucher debit/credit amounts or stock `total_value` outside the balance engine, the stock engine and the integrity diagnostics (`npm run audit:balance-recompute`); a new file must have none (audit 3.8). | When every baseline count is zero: reports read only from the engines. |
| `inline-role-check-ratchet` | Per-file counts of inline comparisons of a role value with a role-name literal (`role === "Admin"` …) in `server/` and `client/src` (`npm run audit:inline-role-checks`); a new file must have none. Use `hasRolePermission` from `shared/accessControlV2RolePermissions.ts` (audit 3.9). | When every baseline count is zero. |
| `test-typecheck-ratchet` | Per-file counts of type errors in tests, which `tsconfig.json` excludes (`npm run check:tests` runs `tsc -p tsconfig.tests.json`); a file not in the baseline must type-check cleanly. | When every baseline count is zero: `check:tests` becomes a plain zero-error type-check. |
| `client-api-url-ratchet` | Per-file counts of raw API URL strings (string or template literals starting with `/api/`) in `client/src` outside the endpoint registry and request pipeline in `client/src/lib/api` (`npm run audit:client-api-urls`). | When every baseline count is zero: a raw `/api/` string outside `client/src/lib/api` becomes a lint error. |
| `layering-debt-ratchet` | Per-file counts of raw `fetch(` in client pages/components, route files importing `server/db`, and `vi.mock(` in tests (`npm run audit:layering-debt`). | When every baseline count is zero. |
| `promise-lint-ratchet` | Per-file counts of type-aware `no-floating-promises` and `no-misused-promises` findings in server/ and client/src (`npm run lint:promises`; `npm run lint:promises:changed` checks only changed files); a file not in the baseline must have none. | When every baseline count is zero: move both rules into eslint.config.js under the zero-findings lint. |
| `theme-token-ratchet` | Page/component-scoped stylesheets (client `.css` outside `client/src/styles/`) and per-file counts of raw Tailwind palette utilities (`bg-green-500/10`, `dark:text-slate-400` ...) in client source (`npm run audit:theme-tokens`); `scripts/codemod-semantic-colour-tokens.mjs` migrates a module to the semantic tokens. | When no page stylesheet remains and every palette count is zero (categorical palettes such as `lib/statusColors.ts` moved to tokens). |
| `unbounded-list-endpoints` | GET handlers under `server/routes` that return an array read with `select()` and no LIMIT (`npm run audit:unbounded-lists`); bound one with `sendBoundedList` in `server/lib/sqlListPage.ts`. | When the list is empty. |
| `ui-unification-ratchet` | Per-file counts of legacy UI patterns (`npm run audit:ui-unification`). | When every baseline count is zero. |
| `voucher-write-evidence-review` | The reviewed inventory of files that create voucher rows (`npm run audit:write-evidence`). | When `write-evidence-baseline` has no voucher backlog and only canonical writers create vouchers. |
| `write-evidence-baseline` | Stock writes without journal evidence and voucher writes without request identity (`npm run audit:write-evidence`). | When both ceilings are zero. |
