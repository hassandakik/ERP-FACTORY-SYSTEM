# CI workflow ownership and validation

PR validation protects a proposed change. Main Certification verifies the exact merged revision. Release packaging, operational rehearsals, and repair automation have separate entry points so they do not produce irrelevant PR check rows.

## Required PR checks

The three aggregate contexts below are the intended repository policy. The live ruleset was observed without required status checks on 2026-12-11; applying the new required contexts is a separate administrative step after verification. This branch does not modify GitHub settings.

| Producer | Required contexts |
| --- | --- |
| `pr-checks.yml` | `Check / Build / Lint / Test` — core and applicable UI, migration and Actions quality checks |
| `security.yml` | `Security CI` — dependency, secrets, focused permissions, Semgrep, CodeQL and fuzz |
| `domain-contracts.yml` | `Business CI` — domain selection, accounting/stock/offline and reusable browser contracts |

Individual check names remain visible for diagnosis. The aggregate rejects failed, cancelled, missing or unexpectedly skipped selected jobs. CodeQL also runs on every pull request, except from Dependabot and forks, whose tokens cannot upload results; explicitly excluded bot/fork checks retain their existing scope; a skip is not a pass for a selected test.

Required producer workflows must run on every PR targeting `main`. They cannot use workflow-level path filters. The policy verifier parses YAML, checks exact job names, and rejects missing PR events, restricted paths, branch exclusions, and missing synchronization events. It runs inside the always-selected Repository Audits lane, whose result is enforced by the aggregate check. The read-only maintenance audit also checks the live rules against this policy.

## Which workflow to use

| Workflow | Automatic events | Manual entry point and purpose |
| --- | --- | --- |
| `pr-checks.yml` | PR to main | `only: all`, `ci`, `ui-quality`, `actions-quality`, `protection-policy`, `code-file-line-policy`, `database-migrations`, or `runner-smoke` |
| `security.yml` | PR (including CodeQL), weekly CodeQL on main, existing security schedules | `all`, `security`, `codeql`, or `security-fuzz`; full Semgrep is in security maintenance |
| `domain-contracts.yml` | Relevant PR changes targeting main | `only: all`, `offline`, `stock-transfer`, `intercompany`, `engineering`, `posting-postgres`, or `desktop-responsive` (the desktop route audit, reported outside the Business CI aggregate) |
| `e2e.yml` | Reusable workflow called by Domain Contracts on PRs to main | `all`, `business-journeys`, `realtime-verification`, `browser-e2e`, `query-safety`, or `factory-blue-theme-phase5`; `all` runs browser/query suites only; use PR Checks for source-size and migrations |
| `native-builds.yml` | Weekly desktop, mobile and Gradle integrity; `desktop-v*` tags build the MSIX; changes on main that installed Windows apps need publish an app update | `all`, `desktop-shell`, `mobile-shell`, `gradle-wrapper-integrity`, `desktop-release` (with a `version` input; not part of `all`), or `desktop-update` (from main: build, test and publish the app update) |
| `nightly-training-audit.yml` (workflow name `Nightly`) | 02:15 UTC audit; 00:17 UTC mutation testing; Sunday 01:17 UTC disposable backup/restore rehearsal (no PR or push triggers) | `audit` (plan, record and publish the training videos, which the 02:15 UTC run skips, plus fake transactions and whole-system regression), `mutation-testing`, `resilience-rehearsal`, `record` (with `topic`), `publish` (one `topic` from `source_run_id`), or `system-regression` |
| `bots.yml` | Dependabot PR events | No manual entry point |
| `main-ci.yml` | Main pushes | Lightweight exact-SHA build, migration and startup proof; manual smoke on the chosen branch |
| `main-certification.yml` | Manual dispatch on current main | Certifies current main only; its exact-SHA guard and parallel job graph are unchanged |
| `security-maintenance.yml` | Full Semgrep schedule; Scorecards main/rule/schedule events; weekly Actions audit | `all`, `semgrep`, `scorecards`, or `actions-quality` |
| `repair-intake.yml` | Completed main smoke, main certification and scheduled Security runs | Evidence intake with summary, HTTPS evidence URL, and validated main base |
| `repo-maintenance.yml` | Maintenance schedules | Choose one job per run, including `source-line-report` and the hourly read-only `release-note-audit` |

`release.yml` keeps its existing contract. Existing disabled workflows and protected publication environments are not enabled or modified by this cleanup. The live-backup workflow remains separate from the disposable rehearsal.

These files stay standalone on purpose. The training upload gateway pins `nightly-training-audit.yml` by OIDC `workflow_ref`, so that file keeps its name; on 2026-12-01 it absorbed the former `training-videos.yml`, `publish-training-video.yml`, `nightly-system-regression.yml` and `nightly.yml`. Every run other than the audit (manual runs, the mutation and rehearsal crons, pull requests) gets its own run name, so the planner's last-successful-nightly lookup ignores them. `security-maintenance.yml` keeps Scorecards as the single OIDC writer, and `repair-intake.yml` keeps its `workflow_run` trigger away from PR workflows.

## Removed disabled workflows

On 2026-12-01 the owner removed four workflows that had been disabled in GitHub: `backup-restore-verification.yml` (live-backup restore check; it failed on row-level security because Render offers no `BYPASSRLS` login), `ci-repair-bot.yml`, `pullfrog.yml` and `remote-support-rollout-e2e.yml`. The remote-support offline invariant gate (`verify-remote-support-invariants.mjs`) still runs on relevant PRs in the Engineering Evidence Gates job; only the staging canary was removed. The files remain in git history if one is ever needed again.

## Per-phase workflows are not allowed

Do not add a workflow per audit phase, program wave, or one-time branch task. The permanent `main-ci.yml` is a deliberate separate owner for automatic smoke validation: the authoritative manual Main Certification must never be reported successful by a lightweight smoke. Add a job (or a step) to the owning workflow, with a `paths` filter and an `only` dispatch option. The historical engineering phase 1 and 3–6 gates and the phase 2 central-posting unit test now run in the `Engineering Evidence Gates` job of `domain-contracts.yml`; the phase 2 disposable PostgreSQL contracts run in its `posting-postgres` job. `tests/ci-workflow-inventory.node.test.mjs` fails when a new workflow file appears that is not on the approved list.

## Historical phase checks and retained coverage

| Previous phase jobs | Current owner | Preserved behavior |
| --- | --- | --- |
| Acceptance, encrypted snapshots, release-gate scripts, writer fence, phase 8 and phase 9 contracts | Offline and LAN Contracts | 32 distinct test files, seven fixed formatting paths, PostgreSQL 17 apply/drill proofs, and the separate Docker writer-fence test |
| Stock-transfer source checks and schema integration | Stock Transfer Approval Contracts | 15 distinct test files; focused source tests run without a database URL; migration/certification steps use disposable PostgreSQL 18 and their original guard flags |
| Hardcoded intercompany feature-branch job | Intercompany Contracts | 22 distinct test files, 70 fixed formatting inputs, PostgreSQL 18 migration/apply/verification; functional dependency paths replace the branch name |
| Standalone full repository typecheck, frontend regression, and production-build wrappers | Core PR lanes; manual domain fallbacks | Full checks run once in their applicable core lane; manual domain runs retain equivalent full checks |
| Factory theme | Manual jobs in `e2e.yml` | Theme contracts and the responsive browser matrix retain their original commands |

The offline phase 8/9 merge uses the union of both suites, including the phase 9 boundary and policy tests. Focused backend and browser tests remain in the domain jobs because the core lane selection differs for client-only, server-only, and edge-script changes. Being included in a global test configuration is not enough to prove equivalent trigger coverage.

Independent tests in a domain continue after a sibling test fails, provided dependency installation succeeded. No test failure is ignored. Database proofs require successful schema setup. Consolidation does mean an infrastructure failure in the shared checkout, install, or service startup blocks that domain job.

The intercompany formatter exposed one existing formatting defect in `server/routes/voucherRoutes.ts`. Only its line wrapping changed; routing behavior is unchanged.

## Change selection and accepted skips

`scripts/ci-classify-changes.mjs` selects the core and UI lanes from one PR file-list retrieval. `scripts/ci-path-filter.mjs` also serves domain, browser, native, mutation, and post-merge selectors. Renames include both paths. Unavailable, malformed, empty, truncated, or inconsistent file information selects all applicable checks instead of silently narrowing protection.

`scripts/ci-check-gate.mjs` rejects unsuccessful detection, missing or invalid flags, a selected job whose result is anything other than success, and an unselected job whose result is not skipped. Backend coverage must succeed whenever backend tests are selected. Coverage aggregation remains dependent on successful shards; a skip after a failed shard is a failure consequence, not an unnecessary check.

The required untranslated-text job explicitly fails if selection is unavailable. Its own ratchet scripts and fixtures select that lane. Formatting uses a complete Git base-to-HEAD comparison with NUL-delimited paths, so API caps, errors, spaces, and newlines cannot become a false no-files success.

Conditional native, domain, browser, mutation, and Dependabot jobs can still legitimately skip. Dependabot inspection is read-only, the write job revalidates author/repository/base/draft/head, and the final auto-merge request is bound to the inspected SHA. Repair intake executes no source or artifacts from the triggering run.

## Inventory comparison

Baseline: `2183b7453a74e64c0015c77dfb779f69721da14a`. The table expands the eight backend shards and covers the seven ordinary PR workflows observed in PRs [3414](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/pull/3414) and [3419](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/pull/3419). Narrow training and remote-support workflows can add checks when their own paths match.

| Workflow group | Baseline job rows | Current job rows |
| --- | ---: | ---: |
| Core PR checks | 26 | 23 |
| Phase/domain contracts | 14 | 4 |
| Security | 9 | 7 |
| Native | 5 | 4 |
| E2E | 5 | 3 |
| Bots | 4 | 2 |
| Mutation/nightly | 3 | 2 |
| **Total with backend shards selected** | **66** | **45** |

This removes 21 ordinary PR job rows, a 31.8% reduction. The repository has more workflow files because maintenance and releases now have independent event entry points. YAML file count is not the number of PR checks.

Historical PR 3414 had 28 successful, 10 failed, and 28 skipped jobs. PR 3419 had 33 successful, 10 failed, and 23 skipped jobs. Their summed non-skipped job elapsed times were 240.05 and 242.13 minutes; their observed execution spans were 82m53s and 77m31s. These are elapsed-time proxies, not billed minutes. Both historical runs failed, so they are not a controlled performance comparison with a passing cleanup PR.

## Dependency and build decision

Keep the existing lockfile-based npm download caches and fresh `npm ci`. Do not share mutable `node_modules` between jobs; installation includes repository setup behavior. Domain consolidation shares one installation per functional job while preserving its focused suites and isolated database.

The eight backend build steps totaled only 89 seconds in PR 3414 and 86 seconds in PR 3419. Their producer Build jobs took 68 and 60 seconds including setup and installation. A new `needs: build` dependency would serialize work that currently overlaps. A zero-transfer, sufficient-runner estimate adds roughly 47–60 seconds per shard before testing; artifact transfer would add more. The proposed artifact-reuse experiment was therefore removed before delivery.

Main Certification's successful [exact-baseline run](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/actions/runs/45400655105) also showed the benefit of parallelism: all backend jobs began before static checks finished, seven completed their local build first, and the smoke job finished first. Main Certification remains byte-for-byte unchanged. No measured hosted speedup is claimed by this structural cleanup.

## Validation and deployment boundary

Local validation covers workflow syntax/security, executable classifier/gate/policy regression cases, domain selectors, focused offline and stock-transfer suites, formatting, type checking, production build, and repository audits. The PR checks provide the final hosted evidence for its head. Docker-backed integration and online security publication are verified in their hosted jobs, not inferred from a YAML parser.

`render.yaml`, `build.mjs`, release scripts, production settings, and deployment credentials are unchanged. The repository records a difference between the intended `checksPass` Blueprint setting and the last observed live Render setting; see `docs/RUNBOOK.md`. This CI cleanup does not establish or change a live Render deployment gate. A release still requires the governed PR and successful certification of the resulting main SHA under the release policy.


## Runner startup and queue triage

Use **PR Checks → Run workflow → only: runner-smoke** to test the three Linux hosted-runner labels used by repository CI, Docker availability, and the pinned Node.js runtime independently of the application and database suites. It intentionally has no write permissions or required check context. Dispatch it on the branch being tested; do not treat its result as application certification.

PR workflows cancel superseded runs for the same PR. Do not rerun outdated commits merely to clear cancellation history. Manual dispatch selectors and schedule expressions are separated in concurrency groups so different diagnostic selections and scheduled lanes cannot replace each other's pending runs. Scorecards still runs on main pushes and scheduled maintenance remains enabled. A queued run may not yet have a runner; inspect job start times before diagnosing an application failure.

A startup_failure with no jobs cannot be diagnosed from application logs. Inspect the Actions run annotation and repository/owner Actions settings (permissions, billing/spending, hosted-runner availability, and workflow approval). The historical BuildFailed placeholder returned a deleted workflow record and zero jobs during the December 11, 2026 investigation; recent successful hosted-runner jobs show that execution has resumed, but the historical cause is not established. Do not disable required checks or grant broader tokens to work around a runner delay. If the diagnostic itself is queued, the owner must inspect the repository's Actions settings and runner capacity. If it passes but application jobs fail, fix those specific jobs.


## CI duplicate execution ownership

- **PR Checks** is the sole owner of the source-line policy and disposable database migration jobs. Both E2E copies were identical from permissions through their final step. E2E `only: all` now runs all E2E specialists, not those two unrelated checks; use PR Checks `only: all`, `code-file-line-policy`, or `database-migrations` for the canonical jobs.
- **Security** owns weekly production and all-dependency vulnerability audits at 04:17 UTC Monday. Repository Maintenance keeps lockfile registry, workspace hygiene and toolchain coherence on that schedule, while its manual `dependency-toolchain-health` selection still runs both vulnerability scopes in the same install/job. The former duplicate full-tooling job and unreachable push-only path detector are removed.
- The dependency gate captures the exact npm v2 JSON response it enforces using `--report=path`. Production-only runs perform one npm audit call, and deep runs perform one call per scope. Error or incomplete reports fail closed. No advisory exception or severity threshold changes.
- Preserve fresh isolated installs and builds for parallel database shards, the independent no-DDL boot proof, browser bundles and exact-main certification until a measured replacement demonstrates equivalent isolation and coverage. Fixed-file formatting and specialist TypeScript checks are not identical to changed-file-selected gates; retain them until their selection parity is proven.


## Migration CI race and exact-main smoke

Migration tests share one PostgreSQL cluster even though their databases differ. PostgreSQL roles are cluster-wide: concurrent test processes previously raced while applying migration 0069 (`pg_authid_rolname_index`). `test:db:migrations` now runs files serially; intra-test concurrency proofs remain unchanged. No shipped migration or checksum was changed.

Main CI runs on main pushes and builds and migrates a disposable PostgreSQL 18 database, then proves production-mode startup without DDL. It uses no production credentials and does not publish Main Certification or authorize deployment. Full certification remains explicit and unchanged. Concurrency allows the active run to finish and retains only the newest pending run on the same ref; do not assume every intermediate main SHA was certified.

### Scheduled workload isolation

The nightly mutation and restore jobs start before the 02:15 UTC audit, instead of competing for runners during its heavy regression and recording jobs. The eight recording shards retain their full coverage with at most four running at once. Queue delays can still overlap schedules. Weekly native checks now exercise the desktop and mobile shell as well as Gradle integrity, without a dormant PR path detector. The nightly backend regression runs in four test shards plus the access sweeps, like the PR checks, because one runner could no longer finish it inside its time limit. All manual specialist selectors remain available. Nightly manual `system-regression` failures also trigger the existing investigation report.

### Ruleset and Render rollout

The owner must enable the three aggregate required status checks, strict up-to-date mode, PR-only changes, non-fast-forward protection and deletion protection in the existing Protect main ruleset, with no routine bypass. Do this after a current PR has successfully produced all three contexts; do not require scheduled-only or post-merge contexts on PR heads. The live ruleset was missing required checks and non-fast-forward protection when inspected on 2026-12-11. No live settings are modified by the repository branch.

Before a production release under the full manual certification policy, set Render Auto-Deploy Off and use the exact-SHA preflight and postdeploy evidence checker in the production deployment checklist. Render's After CI Checks Pass setting does not guarantee the completion of an undispatched manual workflow. The blueprint is not linked to the live service, so no blueprint edit alone changes production. Main smoke/certification failures now feed repair intake; a stale success cannot close a newer main issue, and a successful security schedule cannot close an unrelated security failure.

### Workflow linter compatibility

The browser reusable workflow retains GitHub's supported `./.github/workflows/e2e.yml` syntax, which resolves to the caller's exact commit. The single `self-repository` annotation is a temporary compatibility exception: pinned actionlint 1.7.12 rejects the new `$/` syntax (rhysd/actionlint#760). Remove the annotation and adopt `$/` once the pinned linter supports it. All other zizmor findings and actionlint errors still gate Core CI. The Main CI summary uses a shell environment variable for job status rather than interpolating an expression into the shell program.

The release-note audit checks main PRs merged in the last 48 hours (since rollout) hourly, even if their push/PR workflows were skipped. It validates the merged note manifest and added note at the exact merge SHA, flags missing/invalid notes and dedicated folds separately, and never writes a release. An operator can expand the window on a trusted checkout with `GITHUB_REPOSITORY=owner/repo node scripts/merged-release-audit.mjs --since <ISO date>` and authorized read-only GitHub CLI access. Query the reported PR and existing history before any backfill; separate release recovery owns numbering and must not create duplicates.
