# Branch Protection, Required Checks, and CI Ownership

This document records how the `main` protection model got to where it is: the Wave 1 CI-consolidation audit completed on 2026-09-13, the 2026-11-21 ruleset finding and the 2026-11-23 workflow consolidation.

**The current required checks are not listed here.** They are the ten contexts in `config/pr-protection-policy.json`, explained in `.github/RELEASE_GOVERNANCE.md`. The 16-context list and the inventory tables below are the state at the Wave 1 audit, kept as history; the five `ci/circleci: *` contexts in them are retired and no longer required.

Audit baseline: `cefa631f157559ceca6d604818a9a003d63dc338`.

Wave 1 is an inventory and ownership exercise only. It does **not** weaken, delete, rename, or change the trigger of any check. Later consolidation waves must preserve equivalent or stronger coverage before retiring a workflow or required status context.

## Current workflow ownership (2026-11-24)

See [CI workflow ownership and validation](../operations/ci-workflow-guide.md) for current entry points, the 45-job ordinary PR inventory, retained domain coverage, and validation boundaries. Required contexts remain unchanged from the live ruleset. The following consolidation table is historical; it describes the 2026-11-23 layout before event separation.

## Workflow consolidation (2026-11-23, historical)

The 52 workflow files were consolidated into 18. **No status-check name changed**, so the branch ruleset needs no edit. Workflow file names in the Wave 1 inventory tables further down are the pre-consolidation names; the table records where each job lived on that date.

How a moved job keeps its exact former behaviour:

- Its job id and its `name:` (the status-check context) are unchanged. Where an id collided, the old id was kept as `name:`.
- Its `if:` restates the former workflow's triggers: event, branch or tag, base branch, cron string (`github.event.schedule`), and `workflow_dispatch`. The former `if:` is appended verbatim.
- Former workflow-level `paths:` filters run in a `Detect changed paths` job (`scripts/ci-path-filter.mjs`). It **fails open**: whenever the changed files cannot be determined exactly, every job runs.
- Former workflow-level `permissions` and `env` are set on each job. Every consolidated workflow itself declares `permissions: {}`.
- Manual runs take an `only` input that selects the jobs of one former workflow.

Files deliberately **not** merged:

- `nightly-training-audit.yml`: `training/gateway/api/upload-url.js` authorizes uploads by the OIDC `workflow_ref` of this exact path, so it keeps its name. On 2026-12-01 it absorbed `training-videos.yml`, `publish-training-video.yml`, `nightly-system-regression.yml` and `nightly.yml` (see the table below).
- `ci-repair-bot.yml`, `backup-restore-verification.yml`, `remote-support-rollout-e2e.yml` and `pullfrog.yml` were **disabled in GitHub**, so they were not merged. They were deleted on 2026-12-01 (see `docs/operations/ci-workflow-guide.md`).
- `release.yml` holds only the manual release matrix. It must stay free of automatic triggers at file level.
- `main-certification.yml` is the post-merge certification. `.circleci/config.yml` still contains a bridge that looks the run up by its name, `Main Certification`, so keep that name while the file exists. The bridge's five `ci/circleci: *` statuses are retired from the required set (`retiredCompatibilityContexts` in `config/pr-protection-policy.json`), and per `.github/RELEASE_GOVERNANCE.md` CircleCI no longer reports on this repository.

| Old workflow file | New file | Jobs (check name) |
|---|---|---|
| `ci.yml` | `pr-checks.yml` | `Detect Changes`, `Repository Audits`, `Type-check`, `Lint / Format`, `Build`, `Backend / Database Tests (${{ matrix.shard }}/8)`, `Backend Coverage Thresholds`, `Frontend Tests`, `Check / Build / Lint / Test` **(required)** |
| `ui-quality.yml` | `pr-checks.yml` | `Detect UI quality changes` (id `changes`→`ui-changes`), `Classified untranslated-text audit` **(required)**, `RTL / Accessibility`, `Mobile Responsiveness` |
| `actions-quality.yml` | `pr-checks.yml` | `actionlint` **(required)**, `zizmor` **(required)** |
| `protection-policy.yml` | `pr-checks.yml` | `Protection policy contract` |
| `code-file-line-policy.yml` | `pr-checks.yml` | `Source file line policy` |
| `loc-size-audit.yml` | `pr-checks.yml` | `Count tracked source file lines` |
| `database-migration-tests.yml` | `pr-checks.yml` | `Migrations (fresh install, adoption, no-DDL boot)` |
| `security.yml` | `security.yml` | `Dependency audit` **(required)**, `Dependency Review`, `Secret scan` **(required)**, `Focused security readiness` **(required)** |
| `codeql.yml` | `security.yml` | `Analyze JavaScript / TypeScript` **(required)** |
| `semgrep.yml` | `security.yml` | `Semgrep CE new-findings gate` **(required)**, `Semgrep CE full repository audit` |
| `security-fuzz.yml` | `security.yml` | `Fuzz security input boundaries` |
| `scorecards.yml` | `security.yml` | `Scorecards analysis` |
| `browser-e2e.yml` | `e2e.yml` | `transactional-browser-e2e` |
| `business-journeys.yml` | `e2e.yml` | `business-journeys` |
| `realtime-verification.yml` | `e2e.yml` | `realtime-browser-verification` |
| `performance-database-safety.yml` | `e2e.yml` | `query-safety` |
| `desktop-shell.yml` | `native-builds.yml` | `Launch the real Electron shell` |
| `mobile-shell.yml` | `native-builds.yml` | `Run the native bundle at the WebView origin` |
| `build-windows.yml` | `native-builds.yml` | `build-msix` |
| `gradle-wrapper-integrity.yml` | `native-builds.yml` | `Verify official Gradle wrapper and distribution` |
| `offline-phase5-acceptance.yml` | `phase-contracts.yml` | `acceptance-unit` |
| `offline-phase5-check.yml` | `phase-contracts.yml` | `encrypted-snapshots`, `repository-typecheck`, `frontend-regression`, `production-build` |
| `offline-phase6-contract.yml` | `phase-contracts.yml` | `Non-destructive release-gate tests` |
| `offline-phase7-contract.yml` | `phase-contracts.yml` | `writer-fence-contract` |
| `offline-phase8-contract.yml` | `phase-contracts.yml` | `phase8-contract` |
| `offline-phase9-contract.yml` | `phase-contracts.yml` | `phase9-contract` |
| `stock-transfer-order-wa-certification.yml` | `phase-contracts.yml` | `Typecheck, build and focused revision tests`, `Disposable PostgreSQL 18 schema integration` |
| `intercompany-phase5-isolated.yml` | `phase-contracts.yml` | `phase5-isolated` |
| `factory-blue-theme-phase5.yml` | `phase-contracts.yml` | `Theme contracts and 36-case responsive matrix` |
| `mutation-testing.yml` | `nightly.yml`, then `nightly-training-audit.yml` | `mutation-testing` |
| `resilience-rehearsal.yml` | `nightly.yml`, then `nightly-training-audit.yml` | `backup-restore-rehearsal` |
| `production-canary.yml` | `repo-maintenance.yml` | `Verify production health` |
| `repository-janitor.yml` | `repo-maintenance.yml` | `Delete only confirmed merged branch refs`, `Read-only stale-branch audit` |
| `architecture-drift.yml` | `repo-maintenance.yml` | `Detect dependency and repository drift` |
| `dependency-toolchain-health.yml` | `repo-maintenance.yml` | `Production dependency / toolchain health` (scheduled hygiene; both vulnerability scopes on manual dispatch; scheduled scans owned by Security) |
| `release-governance.yml` | `repo-maintenance.yml` | `Protect main and release path` **(post-merge)** |
| `release-verification.yml` | `release.yml` | `verify` |
| `dependabot-automerge.yml` | `bots.yml` | `Verify Dependabot update with read-only token`, `Queue authorized patch/minor update` |
| `ai-repair-intake.yml` | `bots.yml` | `Reconcile repair issue for main workflow`, `Create repair issue from supplied evidence` |
| `ci-repair-sweep.yml` | `ci-repair-bot.yml` | `Sweep trusted open PRs…` inlined as job `continue-sweep` (`Re-sweep for remaining red PRs`) |
| `main-certification.yml` | `main-certification.yml` (unchanged) | — |
| `nightly-training-audit.yml` | `nightly-training-audit.yml` | unchanged ids; `record` (reusable call) became the inlined `record-training (N)` matrix |
| `training-videos.yml` | `nightly-training-audit.yml` | `record-training (N)`; PR smoke on recorder paths, manual `only: record` |
| `publish-training-video.yml` | `nightly-training-audit.yml` | `Validate training recording without publication privileges`, `Protected publication after successful validation` (id `publish`→`republish`); manual `only: publish` |
| `nightly.yml` | `nightly-training-audit.yml` | `Detect changed paths`, `mutation-testing`, `backup-restore-rehearsal`; the former `all` dispatch option is gone, use `mutation-testing` or `resilience-rehearsal` |
| `nightly-system-regression.yml` | `nightly-training-audit.yml` | `backend`, `frontend`, `audits`, `coverage-ratchet`, `rendered-pages` (formerly prefixed `whole-system / `); manual `only: system-regression` |
| `backup-restore-verification.yml` | `backup-restore-verification.yml` (unchanged) | — |
| `remote-support-rollout-e2e.yml` | `remote-support-rollout-e2e.yml` (unchanged) | — |
| `pullfrog.yml` | `pullfrog.yml` (unchanged) | — |
| `ci-repair-bot.yml` | `ci-repair-bot.yml` (unchanged; absorbs ci-repair-sweep) | — |
| `edge-phase3-validate-once.yml` | **deleted** | only trigger was a push to a deleted branch |
| `universal-excel-phase10-database.yml` | **deleted** | only trigger was a push to a deleted branch |
| `universal-excel-phase10-i18n.yml` | **deleted** | only trigger was a push to a deleted branch |

## Main ruleset at the Wave 1 audit (historical)

> Superseded. The ruleset now requires the ten contexts in `config/pr-protection-policy.json`, as recommended in
> the 2026-11-21 finding below; see `.github/RELEASE_GOVERNANCE.md`. The list in this section is the state that
> finding replaced.

The repository ruleset is `Phase 1 - Protect main and Release Governance`. It targets `refs/heads/main` and, at the time of the audit, enforced:

- pull requests before merge;
- review-thread resolution;
- non-fast-forward protection;
- branch-deletion protection;
- strict required status checks.

At the time of the audit, the ruleset named 16 required status contexts:

1. `Protect main and release path`
2. `Check / Build / Lint / Test`
3. `Secret scan`
4. `Dependency audit`
5. `Focused security readiness`
6. `Analyze JavaScript / TypeScript`
7. `Semgrep CE new-findings gate`
8. `Dependency Review`
9. `actionlint`
10. `zizmor`
11. `Classified untranslated-text audit`
12. `ci/circleci: static-build`
13. `ci/circleci: postgres-regression`
14. `ci/circleci: backend-core-regression`
15. `ci/circleci: frontend-regression`
16. `ci/circleci: security-readiness`

## 2026-11-21 finding: red pull requests reach main

On 2026-11-20 and 2026-11-21 at least six merges each passed their own pull-request CI and still broke `main`
together, and several merged while their own CI was red (for example #3380, merged with seven unformatted files).
Main Certification, which runs on every push to `main`, reported most of these, but it failed on nearly every
commit and nobody acted on it.

Two causes:

1. **The ruleset cannot be satisfied by a pull request.** Fifteen of the sixteen required contexts listed below
   never run on a pull request, so no PR can ever show all of them green. Merging therefore always goes through a
   bypass, and a bypass does not wait for `Check / Build / Lint / Test` either.
2. **Main Certification cancelled itself.** Its concurrency group used `cancel-in-progress: true`, so each merge
   cancelled the run certifying the previous one. A quick series of merges left most `main` SHAs with no verdict.
   Fixed in `main-certification.yml` (runs in progress now finish).

### Recommended ruleset change (repository settings, owner action)

**Status:** done. The required set is now the nine pull-request contexts in `config/pr-protection-policy.json`;
`Protect main and release path` and `Main Certification` are post-merge only, and the `ci/circleci: *` and
`Dependency Review` contexts are retired. `scripts/verify-pr-protection-policy.mjs` checks that every required
context has a `pull_request` producer.

In **Settings → Rules → Rulesets → Phase 1 - Protect main and Release Governance → Require status checks**:

- keep `Check / Build / Lint / Test` required (it runs on every pull request and aggregates audits, type-check,
  lint/format, build, backend/database tests, backend coverage floors and frontend tests);
- remove the fifteen contexts marked "No" in the table below, which only run on `main`, on a schedule or not at
  all, until each has a pull-request trigger;
- keep "require branches to be up to date before merging", so a PR is tested against the `main` it will join;
- stop merging with a bypass.

With that, a pull request cannot merge until its CI is green against current `main`, and Main Certification
returns to its intended job of certifying what landed.

## Required-context audit

Only one of those 16 contexts currently has a normal pull-request execution path: `Check / Build / Lint / Test`, produced by `ci.yml`.

| Required context | Current producer | Normal PR producer? | Wave 1 finding |
|---|---|---:|---|
| `Protect main and release path` | `release-governance.yml` | No | Post-merge governance; unsuitable as a PR-required check |
| `Check / Build / Lint / Test` | `ci.yml` | Yes | Correct canonical PR gate |
| `Secret scan` | `security.yml` | No | Main/scheduled/manual only |
| `Dependency audit` | `security.yml` | No | Main/scheduled/manual only |
| `Focused security readiness` | `security-readiness-parity.yml` | No | Main/manual only |
| `Analyze JavaScript / TypeScript` | `codeql.yml` | No | Main/scheduled only |
| `Semgrep CE new-findings gate` | `semgrep.yml` | No | Job has PR logic, workflow has no PR trigger |
| `Dependency Review` | `dependency-review.yml` | No | Main/manual only |
| `actionlint` | `actions-quality.yml` | No | Workflow has PR-aware code, but no PR trigger |
| `zizmor` | `actions-quality.yml` | No | Main/scheduled/manual only |
| `Classified untranslated-text audit` | `i18n-audit.yml` | No | Main push only |
| `ci/circleci: static-build` | CircleCI compatibility bridge | No | Main-only alias of GitHub CI |
| `ci/circleci: postgres-regression` | CircleCI compatibility bridge | No | Main-only alias of GitHub CI |
| `ci/circleci: backend-core-regression` | CircleCI compatibility bridge | No | Main-only alias of GitHub CI |
| `ci/circleci: frontend-regression` | CircleCI compatibility bridge | No | Main-only alias of GitHub CI |
| `ci/circleci: security-readiness` | CircleCI compatibility bridge | No | Main-only alias of GitHub CI |

This mismatch must be corrected together with workflow-trigger cleanup. Removing or renaming a producer before the ruleset is migrated would make the policy less coherent, not more secure.

## Wave 1 workflow inventory

The repository has 37 GitHub Actions workflow files plus CircleCI compatibility plumbing. Runtime class is based on configured timeout and workload, not an observed wall-clock guarantee.

| Workflow | Trigger summary | Purpose | Runtime class | Consolidation classification |
|---|---|---|---|---|
| `actions-quality.yml` | main, weekly, manual | actionlint + zizmor | Medium | Keep capability; align PR ownership later |
| `ai-repair-intake.yml` | workflow-run, manual | Opens/reconciles repair issues | Light | Separate automation |
| `architecture-drift.yml` | weekly, manual | Dependency/toolchain/migration drift | Medium | Keep scheduled |
| `backup-restore-verification.yml` | weekly, manual | Restore verification from live production backup source | Medium | Keep; unique operational evidence |
| `browser-e2e.yml` | path-filtered main, manual | Transactional browser E2E | Heavy | Keep specialist coverage |
| `build-windows.yml` | desktop tag, manual | Windows MSIX build | Medium | Keep release artifact workflow |
| `ci-repair-bot.yml` | every 15 min, manual | Trusted-PR repair automation | Light/Medium | Separate automation |
| `ci-repair-sweep.yml` | `workflow_call` | Shared trusted-PR failure scan | Light | Keep if repair bot remains |
| `ci.yml` | PR, main, manual | Audits, typecheck, lint/format, build, backend/frontend coverage, aggregate gate | Heavy | Target PR owner |
| `codeql.yml` | main, weekly | CodeQL JS/TS | Medium | Keep specialist security |
| `dependabot-automerge.yml` | PR (Dependabot only) | Queues auto-merge for Dependabot patch/minor updates | Light | Keep |
| `dependency-review.yml` | main, manual | Production dependency policy | Light/Medium | Duplicate security ownership |
| `dependency-toolchain-health.yml` | path-filtered main, weekly, manual | Lockfile/toolchain/dependency health | Medium | Keep periodic/path-specific capability |
| `dispatch-release-verification-once.yml` | main + historical phase branches | Dispatches Release Verification | Light | Remove from normal main path later |
| `exact-main-certification.yml` | main, manual | Exact merged-SHA certification | Very heavy | Target main-certification owner |
| `i18n-audit.yml` | main | Untranslated-text classifier + ratchet | Light | Keep capability; make path/PR appropriate |
| `maintenance-scorecard.yml` | weekly, manual | OpenSSF Scorecard + SARIF | Light/Medium | Direct duplicate; retain one Scorecard owner |
| `mobile-responsive.yml` | path-filtered main, manual | Responsive/multilingual rendered regression | Very heavy | Keep specialist coverage |
| `performance-database-safety.yml` | path-filtered main | Query/resource/residency safety | Light/Medium | Keep specialist contract |
| `phase15-final-certification.yml` | workflow-file changes on main, manual | Historical final 100/100 certification | Very heavy | Legacy; retire after parity confirmation |
| `phase3-completion-verification.yml` | deleted branch, manual | Historical Phase 3 capacity verification | Heavy | Legacy/dead automatic trigger |
| `pr-company-parent-verify.yml` | deleted branch | Historical company-parent regression | Medium | Legacy/dead automatic trigger |
| `pr-po-import-verify.yml` | deleted branch | Historical PO import regression | Medium | Legacy/dead automatic trigger |
| `pr-tests.yml` | PR | Backend/database coverage + frontend coverage | Heavy | Direct duplicate of CI PR lanes |
| `production-canary.yml` | every 15 min, manual | Production health probe | Light | Keep if endpoint configured |
| `realtime-verification.yml` | path-filtered PR, manual | Focused realtime/browser verification | Medium/Heavy | Keep specialist PR coverage |
| `release-governance.yml` | main, daily, manual | Protected-main and merged-PR ancestry | Light | Keep post-merge governance |
| `release-verification-latest-main.yml` | release workflow completion, hourly, manual | Forces latest-main Release Verification | Light | Remove continuous-main coupling later |
| `release-verification.yml` | manual | Broad release evidence | Very heavy | Keep release/manual only |
| `repository-janitor.yml` | daily, manual | Safe branch cleanup/reporting | Light | Keep maintenance |
| `resilience-rehearsal.yml` | main, weekly, manual | Disposable backup/restore | Medium | Remove every-main duplication; keep scheduled/manual if useful |
| `rtl-accessibility.yml` | main, manual | RTL/accessibility/i18n plus generic build/lint/frontend | Heavy | Keep unique contracts; remove generic repetition |
| `scorecards.yml` | protection event, weekly, main, manual | OpenSSF Scorecard + SARIF | Light/Medium | Direct duplicate of maintenance Scorecard |
| `security-readiness-parity.yml` | main, manual | Focused `check:security` | Medium | Duplicate security owner |
| `security.yml` | main, weekly, manual | Dependency gate + full-history secret scanning | Medium | Target dependency/secret owner |
| `semgrep.yml` | main, weekly, manual | Semgrep regression/full scan | Medium | Keep; restore coherent PR trigger if required |

## Direct duplication found

### PR application tests

`ci.yml` already provides backend/database coverage and frontend coverage on pull requests. `pr-tests.yml` independently runs the same expensive families again. A documentation-only pull request demonstrates the difference clearly: `ci.yml` can correctly skip application build/backend/frontend lanes based on changed files, while `pr-tests.yml` still starts the full backend/database and frontend coverage jobs.

Target: `ci.yml` becomes the single authoritative PR application-test owner once parity is proven.

### Main certification

Three systems overlap heavily:

- `ci.yml` on `main` push;
- `exact-main-certification.yml` on `main` push;
- automatically dispatched `release-verification.yml` for current `main`.

They repeat substantial portions of build, disposable database setup, startup migration verification, backend/frontend regression, coverage, smoke, and production-readiness checks.

Target: Main Certification owns exact merged-SHA validation. Release Verification becomes explicit release/manual evidence rather than another every-commit main test suite.

### Resilience

Disposable backup/restore rehearsal is repeated in Exact Main Certification, Resilience Rehearsal, and Phase 15 Final Certification.

`backup-restore-verification.yml` (deleted 2026-12-01 while disabled) was **not** a duplicate: it uniquely dumps a configured live production database source read-only and proves that backup restores into an isolated database.

### Security and dependencies

Production/security checks are distributed across:

- `security.yml`;
- `dependency-review.yml`;
- `dependency-toolchain-health.yml`;
- `architecture-drift.yml`;
- `security-readiness-parity.yml`;
- Exact Main Certification;
- Release Verification;
- Phase 15 Final Certification.

Target: one blocking dependency/secret security owner, distinct CodeQL/Semgrep analysis, and deeper scheduled drift/toolchain work.

### UI, accessibility, and translation

`i18n-audit.yml`, `rtl-accessibility.yml`, `mobile-responsive.yml`, and Release Verification overlap. `rtl-accessibility.yml` also repeats generic typecheck/build/lint/frontend regression that belongs to CI/Main Certification.

Target: retain the unique responsive, browser, RTL, accessibility, and translation assertions while removing generic duplicate build/test execution.

### OpenSSF Scorecard

`scorecards.yml` and `maintenance-scorecard.yml` both run `ossf/scorecard-action` and upload SARIF. This is direct duplicate security work. One scheduled owner is sufficient.

### Release Verification dispatch

`dispatch-release-verification-once.yml` dispatches Release Verification on main pushes. `release-verification-latest-main.yml` independently watches Release Verification and checks hourly whether current main has a run, redispatching when needed.

Target: release verification should be explicit release/manual evidence, not continuously forced for every main commit.

## CircleCI compatibility inventory

`.circleci/config.yml` states that canonical build/test/security validation has moved to GitHub Actions. CircleCI keeps five historical status names for policy compatibility. Its `github-ci-gate` runs on `main` only, waits for the GitHub Actions `Main Certification` run on the exact SHA, then releases five compatibility jobs:

- `ci/circleci: static-build`
- `ci/circleci: postgres-regression`
- `ci/circleci: backend-core-regression`
- `ci/circleci: frontend-regression`
- `ci/circleci: security-readiness`

These are not independent test coverage. The ruleset no longer requires them (they are listed under `retiredCompatibilityContexts` in `config/pr-protection-policy.json`), and `.github/RELEASE_GOVERNANCE.md` records that CircleCI no longer reports. Nothing depends on the bridge any more; `.circleci/config.yml` can be deleted once the owner confirms the CircleCI project is disconnected.

## Removed workflows (2026-10-02)

These workflows were deleted because they could never run again or duplicated another owner:

- `pr-company-parent-verify.yml`, `pr-po-import-verify.yml`, `phase18-bootstrap.yml` (with `.github/scripts/apply_phase18.py` and `fix_phase18_generator.py`), `phase33-parallel-coverage.yml`, `phase33-shard7-diagnostic.yml`, `retail-wave3-finalize.yml`: push triggers on branches that no longer exist.
- `pr1559-self-fix.yml`: one-shot manual repair for a single historical PR.
- `maintenance-scorecard.yml`: duplicate OpenSSF Scorecard run; `scorecards.yml` remains the one owner.

Trigger drift, resolved 2026-10-03:

- `ci-repair-failure-trigger.yml` was deleted. Only its manual job could run, and the guarded CI Repair Bot already scans every 15 minutes and can be dispatched directly.
- `dependabot-automerge.yml` now runs on `pull_request`. Its job runs only for Dependabot PRs and pushes, holds write permissions at job level, and only queues auto-merge, which still waits for the required checks.

The rest of this section is the original analysis, kept for history.

## Historical and dead automatic triggers

The following branch-specific workflows target branches that no longer exist:

- `pr-company-parent-verify.yml` → `fix/company-parent-configuration`
- `pr-po-import-verify.yml` → `fix/po-import-non-parent-suppliers`
- `phase3-completion-verification.yml` → `fix/proforma-capacity-phase3-finalize-20260910`

No current branch matching `program/erp-90-phase-*` was found, so that part of the old Release Verification dispatcher is historical as well.

`phase15-final-certification.yml` is also phase-specific. Its automatic main trigger is limited to changes to that workflow file itself, so it does not normally certify application commits.

## Trigger drift

### `ci-repair-failure-trigger.yml`

The workflow declares only `workflow_dispatch`, but its principal job requires `github.event_name == 'pull_request'`. That job cannot execute from the workflow's declared event. It should be retired if superseded by the repair sweep/bot, or restored to a real safe PR trigger.

### `dependabot-automerge.yml`

The workflow declares only `workflow_dispatch`, while its job condition and inputs require `github.event.pull_request`. A manual event does not contain that payload, so the intended auto-merge job cannot become eligible.

### `actions-quality.yml` and `semgrep.yml`

Both contain explicit PR-aware logic, but neither currently declares a `pull_request` trigger. This is workflow-trigger drift and explains why their contexts are not normal PR checks despite being present in the required-status list.

## Toolchain naming drift

The canonical Node runtime is `24.22.2`. Workflow step names and the deployment docs used to say `24.19.0`; they were normalized to `24.21.0` on 2026-10-02 and moved to `24.22.0` with the Renovate Node update on 2026-10-16 and to `24.22.1` on 2026-10-23, and to `24.22.2` with the Renovate Node update on 2026-11-05.

## Target ownership after consolidation

| Final owner | Responsibility | Trigger model |
|---|---|---|
| **CI** | repository audits, typecheck, lint/format, build, startup migration proof, backend/frontend tests + coverage, coverage ratchet | PR |
| **Main Certification** | exact merged SHA, disposable schema/startup, backend/frontend verification, smoke, production-readiness/observability contracts, exact-main DR proof | main push |
| **Security** | dependency policy + full-history secret scanning | PR/main as appropriate, scheduled deep scans |
| **CodeQL** | semantic code scanning | PR and/or main + scheduled |
| **Semgrep** | new-findings regression + full scheduled scan | PR regression, scheduled full scan |
| **Browser E2E** | transactional rendered flows | relevant paths |
| **UI Quality** | responsive/mobile, RTL, accessibility, i18n and multilingual browser contracts | relevant UI/i18n paths |
| **Performance / DB Safety** | query/resource/residency contracts | relevant server/script paths |
| **Release Governance** | prove main remains protected and arrived through merged PR | main + scheduled |
| **Release Verification** | heavyweight release evidence | explicit release/manual |
| **Operations** | live backup restore, canary, architecture drift, repository janitor, one Scorecard | scheduled/manual |
| **Repair Automation** | intake/sweep/bot | workflow-run/scheduled/manual |
| **Desktop Release** | Windows MSIX | desktop tag/manual |

## Safety constraints for later waves

1. Do not retire `pr-tests.yml` until `ci.yml` is proven to provide equivalent or stronger backend/database and frontend coverage on the same PR head.
2. Do not remove or rename a ruleset-required context until the ruleset is migrated or a deliberate compatibility context exists.
3. Never remove the live backup verification when deduplicating disposable backup rehearsals.
4. Keep CodeQL and Semgrep distinct from generic unit-test CI; they provide different security coverage.
5. Keep specialist browser/realtime/mobile assertions. Remove only their repeated generic build/lint/test work once equivalent prerequisites are guaranteed elsewhere.
6. Preserve all coverage floors and stronger per-file ratchets. Consolidation reduces repeated execution, not thresholds.
7. Preserve fail-closed behavior for security, migrations, main certification, and release governance.
8. Fix workflow trigger drift before making those contexts required on PRs.

## Recommended final protection model

The exact required-check list will be changed only after the replacement workflows exist and are proven. The target is a small set of genuinely pre-merge contexts rather than post-merge contexts masquerading as PR gates.

At minimum, the eventual ruleset should require the canonical CI aggregate plus the security/static-analysis checks that actually run on PR heads. Post-merge Main Certification and Release Governance should remain authoritative main-health evidence but should not block a PR by requiring a context that can only be produced after merge.

## Validation checklist for the consolidation program

Before any later wave is called complete:

- a PR with a real application failure cannot merge;
- backend and frontend coverage floors remain unchanged or stronger;
- migration/startup failures remain blocking;
- secret/dependency/security failures remain blocking where intended;
- the exact merged main SHA receives authoritative certification;
- specialist browser/mobile/RTL/i18n/realtime checks keep their unique assertions;
- the live backup restore verification remains independent;
- no required context can sit pending merely because its workflow has no PR trigger;
- no deleted workflow remains required by the ruleset;
- no CircleCI compatibility alias remains required after the bridge is retired;
- direct pushes, force pushes, deletion, and unresolved review conversations remain protected according to repository policy.

## Wave 1 completion record

Wave 1 completed the following without modifying workflow behavior:

- [x] inventoried all 37 GitHub Actions workflows;
- [x] inventoried the CircleCI compatibility statuses;
- [x] mapped all 16 live required contexts to their producers;
- [x] identified duplicated command and responsibility families;
- [x] identified historical workflows tied to deleted branches;
- [x] identified trigger-broken and PR-trigger-drift workflows;
- [x] identified stale branch-protection and Node-label documentation;
- [x] defined target ownership for the remaining consolidation waves;
- [x] preserved every existing gate, threshold, trigger, test, and required context in Wave 1.

Wave 2 can consolidate PR execution around `ci.yml` using this ownership map rather than guessing which checks are authoritative.
