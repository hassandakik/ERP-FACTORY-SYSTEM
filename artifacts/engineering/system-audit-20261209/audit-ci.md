# CI / Checks / Quality Gates / Release Pipeline audit

Repo: hassan-merhi/erp-factory-system. Local tree: main @ 47b15f7f (2026-12-09 04:00Z; shallow clone, 96 commits). GitHub data: REST, GET only, pulled 2026-12-09; raw JSON and analysis scripts in `/tmp/claude-0/s/748928416110/scratchpad/ci/`.

**Score: 30 / 100.** The pipeline is well designed and currently enforces nothing: GitHub Actions has not started a job since 2026-12-04, branch protection does not exist, and 13 of the last 295 merged PRs (4.4%) merged on a green required check.

---

## A. Metrics

### A1. GitHub Actions is not running

Query: `actions/runs?per_page=1&created=<day>&status=<s>` → `total_count`.

| Day | total | success | failure | cancelled | skipped | startup_failure |
|---|---|---|---|---|---|---|
| 2026-11-25 | 680 | 145 | 43 | 402 | 88 | 0 |
| 2026-11-26 | 485 | 32 | 355 | 48 | 50 | 0 |
| 2026-11-27 | 478 | 70 | 304 | 63 | 41 | 0 |
| 2026-11-28 | 545 | 0 | 493 | 0 | 52 | 0 |
| 2026-11-29 | 8 | 0 | 8 | 0 | 0 | 0 |
| 2026-11-30 | 730 | 0 | 612 | 28 | 79 | 11 |
| 2026-12-01 | 379 | 0 | 0 | 0 | 0 | 379 |
| 2026-12-02 | 432 | 0 | 0 | 0 | 0 | 432 |
| 2026-12-03 | 660 | 0 | 0 | 0 | 0 | 660 |
| 2026-12-04 | 650 | 163 | 134 | 212 | 81 | 60 |
| 2026-12-05 | 153 | 0 | 0 | 0 | 0 | 153 |
| 2026-12-06 | 206 | 0 | 16 | 0 | 0 | 190 |
| 2026-12-07 | 376 | 0 | 0 | 0 | 0 | 376 |
| 2026-12-08 | 496 | 0 | 0 | 0 | 0 | 496 |
| 2026-12-09 (to 04:11Z) | 25 | 0 | 0 | 0 | 0 | 25 |

- The last 1,000 runs (`actions/runs?per_page=100&page=1..10`, 2026-12-07T03:02Z → 2026-12-09T04:11Z) are 1,000/1,000 `startup_failure`: 366 pull_request, 611 push, 21 schedule, 2 Dependabot. Each has `name: ""`, `path: "BuildFailed"`, `display_title: "(Unknown event)"`, 0 jobs, 0 check-runs (example run 48226540325).
- Cause of the Nov 26–30 phase, from the job annotation on run 46133795526 (`check-runs/{job}/annotations`): **"The job was not started because an Actions budget is preventing further use."** Every job "failed" in 2 s with 0 steps.
- Cause of the Dec 1+ `startup_failure` phase: unverified. Consistent with an account billing/plan problem: the branch-protection and ruleset endpoints now answer "Upgrade to GitHub Pro" (A4), while docs/ci/branch-protection.md describes a ruleset that used to exist.
- Last successful run of any workflow: 2026-12-04T20:15:52Z. In the 13 days from Nov 26 to Dec 9, CI ran on one day.

### A2. Per-workflow statistics

Last healthy window: Nov 17–25 + Dec 4, 8,646 runs (the API caps at 1,000 runs per day-query, hit on 5 days). Duration = `updated_at − run_started_at` (wall clock). "succ %" = success / (success + failure).

| Workflow | runs | success | failure | cancelled | skipped | succ % | median min (success) | p90 min (success) |
|---|---|---|---|---|---|---|---|---|
| PR Checks | 383 | 24 | 48 | 311 | 0 | **33** | **52.3** | **109.7** |
| Security | 637 | 237 | 47 | 353 | 0 | 83 | 6.5 | 42.1 |
| E2E | 403 | 155 | 30 | 218 | 0 | 84 | 4.3 | 14.3 |
| Native Builds | 404 | 201 | 8 | 195 | 0 | 96 | 2.5 | 14.1 |
| Nightly (also PR-triggered) | 303 | 73 | 4 | 226 | 0 | 95 | 11.7 | 18.4 |
| Domain Contracts | 178 | 72 | 19 | 87 | 0 | 79 | 3.7 | 12.8 |
| Main Certification (post-merge) | 89 | 34 | 24 | 31 | 0 | **59** | 16.1 | 34.9 |
| Repository Maintenance | 44 | 25 | 14 | 5 | 0 | 64 | 1.7 | 14.7 |
| Security Maintenance | 22 | 7 | 12 | 3 | 0 | 37 | 1.1 | 5.0 |
| Repair Intake (two names) | 1,049 | 57 | 4 | 8 | 980 | — | 0.3 | 5.9 |
| Bots | 603 | 7 | 4 | 3 | 589 | — | 0.6 | 18.3 |
| CI (legacy, pre Nov 23) | 233 | 81 | 47 | 105 | 0 | 63 | 18.1 | 51.9 |
| CodeQL (legacy) | 291 | 199 | 1 | 91 | 0 | 100 | 12.0 | 29.8 |
| Mutation Testing (legacy) | 93 | 57 | 1 | 35 | 0 | 98 | 10.9 | 16.2 |

Current 12-workflow layout only (Nov 24 18:00Z → Nov 25, plus Dec 4; 1,445 runs):

| Workflow [event] | runs | success | failure | cancelled | succ % | median success min |
|---|---|---|---|---|---|---|
| PR Checks [pull_request] | 169 | **3** | 37 | 129 (76%) | **8** | 57.9 |
| Security [pull_request] | 169 | 10 | 30 | 129 | 25 | 38.0 |
| E2E [pull_request] | 169 | 71 | 11 | 87 | 87 | 4.7 |
| Domain Contracts [pull_request] | 169 | 65 | 19 | 85 | 77 | 3.4 |
| Native Builds [pull_request] | 169 | 94 | 4 | 71 | 96 | 1.9 |
| Nightly [pull_request] | 99 | 24 | 1 | 74 | 96 | 11.2 |
| Main Certification [push main] | 20 | 4 | 9 | 7 | 31 | 24.7 |
| Security [push main] | 20 | 5 | 11 | 4 | 31 | 55.5 |
| E2E [push main] | 20 | 10 | 10 | 0 | 50 | 3.2 |
| Repository Maintenance [push main] | 20 | 5 | 13 | 2 | 28 | 0.4 |
| Security Maintenance [push main] | 20 | 5 | 12 | 3 | 29 | 0.9 |

Some Dec 4 failures in this table are budget blocks, not test failures: of 26 completed PR Checks runs sampled, 9 had 0-step jobs.

PR Checks per-job timing (17 real completed runs, `actions/runs/{id}/jobs`):

| Job | median min | in required aggregate? |
|---|---|---|
| Mobile Responsiveness | **47.3** (max 53.7) | no |
| Backend / Database Tests, per shard (8 shards then) | 16.3 (max 22.4) | yes |
| Frontend Tests | 6.9 | yes |
| Migrations (fresh install, adoption, no-DDL boot) | 3.3 | no |
| Architecture census | 2.6 | yes |
| Repository Audits | 2.2 | yes |
| Lint / Format | 2.0 | yes |
| Type-check | 1.5 | yes |
| Build | 1.1 | yes |
| others (RTL, i18n audit, source size, zizmor, actionlint, detect, gate) | < 1 each | mixed |

- **Billable job-minutes per completed PR Checks run: median 198, p90 235.** The longest pole is a job outside the aggregate.
- Most-failing jobs in those 17 runs: aggregate 15, Architecture census 12, Lint / Format 10, Backend tests 10 shard-failures, zizmor 7, i18n audit 6, Type-check 2, Repository Audits 2, Frontend Tests 2.
- Main Certification failures (8 sampled, before Nov 26) are real test failures: backend shards 1/2/3/6 (4 each), Frontend tests and coverage floors (4), API smoke sweep (4), observability verification (3).
- Scheduled runs Nov 17–25: Nightly ERP Training Audit 0/6 green; Resilience Rehearsal 0/1; Production Canary 13/13; Repository Maintenance 9/10.
- Reruns: `run_attempt > 1` on 38 of 9,609 runs (0.4%). The pattern is push again → cancel, not rerun.
- Volume/cost: 2026-11-25: 680 runs, 2,440 wall-minutes; 2026-12-04: 650 runs, 10,218 wall-minutes for 17 merged PRs. Billable minutes are higher (PR Checks: 198 billable vs 58 wall). Estimate, unverified: 15–30k billable minutes on an active day. GitHub Free includes 2,000 minutes/month for private repos, which is about 10 complete PR Checks runs.
- 802 workflows are registered in the repo (`actions/workflows`, all `active`); 12 exist in the tree. 517 were created in August 2026 (one-shot "apply/format/repair" workflows such as "Combo 4D Apply 5", "ChatGPT Temporary Formatter").
- Actor on 8,574 of 8,646 runs: `Hassan-Merhi`. Every agent and the owner push through one account.

### A3. Merge behaviour (last 300 closed PRs, #3300–#3714; 295 merged, Nov 23 → Dec 9)

Required aggregate at merge (`commits/{head_sha}/check-runs?check_name=Check / Build / Lint / Test`):

| Period | merged | green before merge | green only after merge | pending at merge | red at merge | no check at all |
|---|---|---|---|---|---|---|
| before Nov 26 (CI working) | 42 | 13 | 15 | 12 | 2 | 0 |
| Nov 26 – Dec 4 | 197 | 0 | 0 | 22 | 79 | 96 |
| since Dec 5 | 56 | 0 | 0 | 0 | 0 | 56 |
| **Total** | 295 | **13 (4.4%)** | 15 | 34 | 81 | 152 |

The last PR merged on a green required check was #3443 on 2026-11-24.

Open → merge time:

| Period | n | median | p25 | p75 | merged < 60 s |
|---|---|---|---|---|---|
| before Nov 26 | 42 | 2 h 24 m | 24 m | 6 h 06 m | 8 |
| Nov 26 – Dec 4 | 197 | 78 s | 15 s | 15.8 m | 83 |
| since Dec 5 | 56 | **15 s** | 7 s | 3.3 m | 36 |

- Author 294/295 `Hassan-Merhi`; `merged_by` 60/60 `Hassan-Merhi` on the last 60. Branch prefixes: fix/ 159, claude/ 80, feature/ 30, dot/ 12.
- Merged PRs per day: 35 (Dec 1), 34 (Dec 2), 28 (Nov 30), otherwise 7–23.
- Size of the last 60 merged PRs: median 191 changed lines / 8 files; p90 4,936 lines / 91 files. Merged with zero check-runs: #3670 (+72,623/−41,206, 233 files), #3656 (+21,068/−8,251, 299 files), #3681 (+20,149/−1,434, 287 files), #3672 (+19,856/−7,169, 312 files).
- 104 of 295 merged PR titles (35%) start with Fix/Repair/Restore/Renumber/Unblock/Revert.
- Direct pushes to main with no PR (`commits/{sha}/pulls` → `[]`): seven `Merge branch 'claude/…'` commits on 2026-12-08 18:57–20:30Z (committer "Claude"; 3b2cb108, 2a089f3c, 51f76656, 236236b4, 66b9c24f, 5f79cd71, 33fa9ac8; 15 to 1,061 changed lines each), plus d2aa0da8 (Claude) and 25d7e887 (owner). That is 9 of the 54 first-parent commits in the local history (17%).
- Open PRs: 2, both drafts.

### A4. Branch protection: policy vs API

| Source | Says |
|---|---|
| `config/pr-protection-policy.json` | `strictRequiredStatusChecks: true`, 10 required contexts |
| `docs/ci/branch-protection.md:92-102` | ruleset "Phase 1 - Protect main and Release Governance" enforces strict required checks |
| `GET branches/main/protection` | **403 "Upgrade to GitHub Pro or make this repository public to enable this feature."** |
| `GET branches/main` | `protected: false`, `enforcement_level: "off"`, `contexts: []` |
| `GET rulesets`, `GET rules/branches/main` | same 403 |
| Repo settings | private; merge-commit, squash, rebase and auto-merge all allowed |

### A5. Gate inventory

| Gate | Where | Blocking by design? | State on main today |
|---|---|---|---|
| Aggregate "Check / Build / Lint / Test" | pr-checks.yml:685 + scripts/ci-check-gate.mjs | yes, fail-closed | not running |
| Type-check (`npm run check`, 44 s) | pr-checks.yml:191 | yes | passes (coordinator run) |
| Lint, 0 errors / 0 warnings (77 s, 6 GB heap) | pr-checks.yml:247 | yes | **fails** (unused `ReadyRow`) |
| Build (12 s) | pr-checks.yml:329 | yes | passes |
| Backend tests on real PostgreSQL, 4 shards, coverage floors 88/86/88/80 | pr-checks.yml:385, 534 | yes | not run |
| Frontend tests, floors 63/60/54/52 + 658 per-file floors | pr-checks.yml:616 | yes | not run |
| 15 ratchet sections (`config/ratchets.json`) | Repository Audits, census | yes | **company-scope, layering-debt, i18n baseline, ui-unification, orphaned-scripts fail** (coordinator run) |
| Migrations (fresh install, adoption, no-DDL boot) | pr-checks.yml:1338 | not in aggregate, not a required context | not run |
| Mobile Responsiveness, RTL / Accessibility, Source file line policy | pr-checks.yml | not in aggregate, not required | not run |
| Secret scan (TruffleHog verified), Dependency audit, CodeQL, Semgrep new-findings, focused security | security.yml | yes (required contexts) | not run |
| E2E business journeys, realtime, browser E2E (Puppeteer) | e2e.yml | path-filtered, not required | not run |
| Mutation testing, 12 files, per-file floors | nightly-training-audit.yml:1093 | nightly only | not run |
| Main Certification | main-certification.yml | post-merge, reports only | not run; 59% green when it ran |
| Pre-push hook: full `tsc` | scripts/setup-git-hooks.mjs | local, `SKIP_TSC_CHECK=1` bypass | — |
| Local gate `npm run ci:local` | scripts/run-local-pr-checks.sh | honour system | see F3 |

---

## B. Findings

### F1 — GitHub Actions has not executed a job since 2026-12-04; CI ran on 1 of the last 13 days — critical
- **Evidence:** A1. 1,000/1,000 latest runs `startup_failure`; Nov 26–30 job annotation "an Actions budget is preventing further use"; daily counts table.
- **Impact:** No PR check, post-merge certification, security scan, nightly, canary or backup rehearsal runs. Every gate in A5 is inert. The repo keeps creating 150–500 dead runs a day.
- **Fix:** Decide the CI budget deliberately. Either fund Actions for the real load (F6 cuts it roughly 3–5x first) or move the heavy lanes to a self-hosted runner (the 4-core box that already runs the local gate can register as a runner and post real check-runs). Add an alert when `startup_failure` count > 0 for an hour.
- **Effort:** S to restore billing; M for a self-hosted runner.

### F2 — `main` has no branch protection; the documented ruleset does not exist on this plan — critical
- **Evidence:** A4. The API states the feature needs GitHub Pro; `protected: false`. `tests`/`scripts/verify-pr-protection-policy.mjs` only check that the JSON matches workflow job names, not the live setting. docs/ci/branch-protection.md:132-134 already admitted that under the old ruleset "merging therefore always goes through a bypass".
- **Impact:** Anyone holding the owner's token (every agent session) can merge red PRs, push merge commits and direct commits to main. All three happen (A3, F4).
- **Fix:** Upgrade the account (Pro is a few dollars a month) and create the ruleset with the 10 contexts, no bypass actors, linear history, PR required. Add a scheduled job that reads `branches/main/protection` and fails if it drifts from the policy file. Give agents a token that cannot push to main.
- **Effort:** S.

### F3 — 4.4% of merged PRs had a green required check; the local gate that replaced CI is an honour system and is mostly not completed — critical
- **Evidence:** A3 table (13/295). Since Dec 5: 56/56 merged with no check-run, median 15 s after opening. `.claude/skills/local-ci-merge/SKILL.md` says the gate "takes about 1–1.5 hours" and "GitHub Actions is not used for the gate". PR #3708 (+4,179/−455, accounting handover code): "The browser, actions and db stages were stopped before completion at the owner's request; the owner asked to merge without the remaining checks", with 9 static failures waved through as "also fail on origin/main". PR #3670 (+72,623 lines) merged with 8 failing steps on the same argument. PR #3713 (4 s open → merge, migration 0055 plus voucher-edit logic) lists only hand-picked checks.
- **What the local gate skips vs real CI:** the whole Security workflow (CodeQL, Semgrep, TruffleHog, dependency audit, focused security readiness: 6 of the 10 required contexts), Domain Contracts, E2E business journeys, Native Builds. Browser, actionlint and zizmor steps `SKIP` when the binary is missing (run-local-pr-checks.sh:190, 236, 239). It uses whatever PostgreSQL is installed (PR #3708 used 16; CI and production use 18). It runs 8 backend shards (line 34, 174) while pr-checks.yml now runs 4 (line 407, 587). Results live in a scratch `results.txt`; nothing is posted as a commit status, so the only audit trail is prose in the PR body.
- **Impact:** The definition of "green" is whatever the session and owner agree to at the moment. The "pre-existing on main" rule lets each PR inherit and extend a red main.
- **Fix:** Until Actions is back, make the local gate post a signed commit status per stage for the exact SHA (`statuses/{sha}`) and make the merge step refuse unless every required context is `success` on that SHA. Remove the "fails on main too" escape: a red main blocks merges until fixed. Align shard count and Postgres major with pr-checks.yml. After F1/F2 are fixed, delete the skill's merge step.
- **Effort:** M.

### F4 — Unreviewed, unverified code reaches main by direct push and by merge-commit PRs; main is red on its own gates — critical
- **Evidence:** Coordinator's run on 47b15f7f: lint fails (`ReadyRow`, server/services/intercompany/applyHistoricalOtwRehearsalTx.ts:34); company-scope-review, layering-debt, i18n baseline (3,079 vs 2,520), ui-unification and orphaned-scripts ratchets fail. Traced: commits b544d1bf, 951c129f, 750ba956 (the lint error and the linkedReceiptLocalCharges/propertiesFreightHandover scope findings) belong to **PR #3681**: 228 commits, +20,149/−1,434, 287 files, merged 2026-12-08T17:49Z with a true merge commit and zero check-runs. Its own body says "Do not bypass CI or merge" and "full repository typecheck, migration manifest validation, formatting and disposable PostgreSQL execution remain unverified". The ui-unification hits in `client/src/pages/poimport` came through fb694a00, part of the seven PR-less `Merge branch 'claude/…'` pushes (A3). statementHandoverPreview.ts most likely came with PR #3708, the statement-handover PR (inferred from its description; the path lookup returned no commits) (F3).
- **Impact:** Financial posting, intercompany and migration code went to main with no automated verification and no second reader. Each later PR starts from a red baseline, so the ratchets stop meaning "no new debt".
- **Fix:** F2 (no direct push, squash only). Freeze feature merges until main is green on `npm run lint` and `npm run audit:ratchets`. Re-verify #3681 and #3708 against a disposable Postgres 18 before the next production posting run.
- **Effort:** S for the freeze and fixes; M to re-verify the two PRs.

### F5 — Production deploys on every commit to main, with migrations in the start command; three migration-number collisions or migration repairs in four days, one production outage — critical
- **Evidence:** render.yaml:1-13: "This file is not what is deployed … The live service currently auto-deploys on every commit; switch it to 'after CI checks pass'". package.json:66 `start` = `migrate.mjs deploy && node dist/index.js`. PR #3712 "Fix failing deploys: renumber duplicate migration 0053 to 0054": #3708 and #3705 each added an 0053 (#3705's file inferred from PR titles) and merged 84 s apart (21:57:26Z and 21:58:50Z on Dec 8); the runner then refused main for about 6 hours. #3723 "Renumber retired-supplier migration to 0057" (Dec 9 08:21Z) is a second collision. #3671 "fix(migrations): run 0035 sack label backfill in maintenance scope (production outage)". Commit "Restore deployed migration 0037 and append historical receipt schema upgrade" (Dec 7) shows a deployed migration was edited. `release.yml` is `workflow_dispatch` only and does not gate deploys. Live Render deploy history: unverified (access denied).
- **Good parts:** the runner takes an advisory lock, runs each migration in its own transaction with its history row (migrate.mjs:28-29), refuses duplicate numbers, and `/api/health/ready` is the health check, so a failed migration keeps the old instance serving. docs/RUNBOOK.md has a rollback and backup procedure; backups are Render managed.
- **Impact:** Any merge is a production release of an ERP holding ledgers. There is no backup-before-migrate step, no post-deploy smoke that runs today (the canary workflow is in Actions), and "code rollback does not undo migrations" (RUNBOOK:122).
- **Fix:** Set the live service to deploy after checks pass or, better, deploy by a manual/tagged promotion from a commit that Main Certification passed. Move migrations to a pre-deploy command. Prevent collisions at source: name migrations by UTC timestamp, or add a check that fails when the PR's migration number is not `max(main) + 1` and require the branch to be up to date (strict checks). Add a test that forbids edits to any migration present in the manifest.
- **Effort:** S for Render setting and the numbering check; M for a promotion flow.

### F6 — The PR pipeline costs ~200 billable minutes and ~55 minutes wall per run, succeeds 8–33% of the time, and 76–81% of runs are cancelled — high
- **Evidence:** A2. PR Checks median 52–58 min, p90 110 min; 3 green of 169 in the current layout; 198 billable minutes per completed run. Six workflows start on every PR push (PR Checks, Security, E2E, Domain Contracts, Native Builds, Nightly): 169 runs each for about 39 merged PRs, i.e. 4.3 pushes per PR. Each job repeats `npm ci` (20+ installs per push). Mobile Responsiveness alone is 47 min and is not required. Security on PRs is 38 min median.
- **Impact:** This load is what exhausted the Actions budget (F1). Feedback slower than the 15-second merge habit means nobody waits.
- **Fix:** One install job with a cached `node_modules` artifact; run Mobile Responsiveness, Nightly and Native Builds on main or on label only; start the expensive lanes only when the PR is marked ready (drafts get static checks); cut Mobile Responsiveness with sharding; run CodeQL on main plus weekly, Semgrep diff on PRs. Target: under 60 billable minutes and 15 minutes wall per PR push.
- **Effort:** M.

### F7 — main was red most of the time even while CI worked — high
- **Evidence:** Main Certification 34 green / 24 red (59%) in the healthy window, 4/13 in the current layout; failures are real backend, frontend and API-smoke test failures (A2). On push to main: Security 5/16, Repository Maintenance 5/18, Security Maintenance 5/17, E2E 10/20. Before Nov 26, 15 PRs went green only after merge and 12 merged while pending. Repair PRs: #3654 "Repair the failing main checks", #3655 "Fix main's remaining CI and security findings", #3669 "fix(ci): repair the five checks main left failing".
- **Impact:** A red main hides new breakage and makes "pre-existing failure" a standing excuse. A known flaky test is already cited that way (`container-loading-scan` "failed under load but passes 8/8 when run alone", PR #3708).
- **Fix:** Strict required checks (branch up to date) or a merge queue; auto-revert on a red Main Certification; quarantine list for flaky tests with an owner and expiry.
- **Effort:** M.

### F8 — 544k LOC of tests are never type-checked; lint has no type information — medium
- **Evidence:** tsconfig.json `include: client/src, shared, server`, `exclude: **/*.test.ts(x)`; `tests/` is not included; Vitest transpiles without checking. `strict: true`, but no `noUncheckedIndexedAccess`; `skipLibCheck: true`. eslint.config.js has no `projectService` / `recommendedTypeChecked`, so `no-floating-promises` and `no-misused-promises` cannot run in an async Express/Drizzle codebase; `scripts/**` and `*.js` are ignored (334 script files, including migration and repair scripts, are unlinted); off: `no-non-null-assertion`, `no-empty-function`, `no-console`.
- **Good parts:** `react-hooks/exhaustive-deps`, `rules-of-hooks`, `no-explicit-any` and unused-imports are errors; the lint gate is 0 errors and 0 warnings.
- **Fix:** Add `tsconfig.tests.json` and check it in CI (expect a backlog; ratchet it). Turn on type-aware lint for `server/**` with `no-floating-promises` and `no-misused-promises` first. Lint `scripts/db/**`.
- **Effort:** M.

### F9 — Seven PR jobs sit outside the aggregate and four are required by nothing, including the migration job — medium
- **Evidence:** `ci-gate.needs` (pr-checks.yml:695-705) lists changes, repo-audits, typecheck, lint-format, build, backend-tests, backend-coverage-merge, frontend-tests, architecture-census, architecture-regression. Not included: i18n-audit, actionlint, zizmor (separately required in the policy) and migrations, rtl-accessibility, mobile-responsive, source-size (in neither `needs` nor `requiredContexts`).
- **Impact:** Even with enforcement restored, a PR that breaks fresh-install migrations or duplicates a migration number can merge. F5 shows this is the failure that actually hurts.
- **Fix:** Add `migrations` and `source-size` to `ci-gate.needs` and to `scripts/ci-check-gate.mjs` LANES.
- **Effort:** S.

### F10 — E2E and mutation coverage are thin for the size of the product — medium
- **Evidence:** tests/e2e has 12 files (5 top-level scripts, 1,269 LOC, plus 4 small directories) driven by Puppeteer/Chromium, against roughly 2,600 routes and 1,000 pages (figures from the brief). E2E jobs are path-filtered and not required. Stryker mutates 12 files (money, inventory math, posting-engine helpers, session/authorization policy) with `break: null` and per-file floors, nightly only, and nightly is not running.
- **Good parts:** the mutated files are the right ones; PR #3670 reports 90.6%.
- **Fix:** Add 10–15 journey tests for the money paths (sale → voucher → ledger, purchase → stock, transfer, period close) and make the business-journey job required for changes under `server/services/accounting` and `intercompany`. Extend mutation to voucher posting services.
- **Effort:** L.

### F11 — A quarter of test files mock modules; more files mock the database than use it — medium
- **Evidence:** 3,116 test files, about 19,469 test cases, 543,871 LOC. `vi.mock(` in 735 files (24%), 2,739 calls; 225 files mock db/storage modules; about 163 files reference a real Postgres. The layering-debt ratchet already tracks vi-mock count (2,765 vs allowance 2,751 on main, coordinator run).
- **Counter-evidence (good):** source-text assertion tests are nearly gone: 14 files (0.4%) read application source via `fs`, the ratchet is at 0 and PR #3670 converted the last eight suites to behaviour tests. `.skip` 0, `.only` 0, `.todo` 0; 1 snapshot file. Backend tests run against real PostgreSQL, serially (`pool: forks`, `fileParallelism: false`).
- **Flake sources, unverified:** 126 `setTimeout`/sleep calls in 98 test files; serial shared-database execution means ordering dependence is possible.
- **Fix:** Keep the vi-mock ratchet; convert the db-mocking suites for posting and stock paths to the Postgres harness first.
- **Effort:** L.

### F12 — 802 registered workflows and a culture of one-shot "apply" workflows — medium
- **Evidence:** A2. 790 workflow definitions that no longer exist in the tree remain `active`; names show CI was used as a remote shell that commits to branches ("Apply Factory Proforma Quantity Fix v3", "Branch Prettier Fix", "Automation Main CI Repair"). `.circleci/config.yml` (156 lines) is a retired bridge whose five jobs only `echo` a green message (lines 100-123); the policy file lists its contexts as retired.
- **Impact:** Any branch can add a workflow with write permissions and run it; history shows it was routine. Stale `workflow_dispatch` entries remain triggerable on old refs.
- **Fix:** Delete `.circleci/`. Restrict Actions to workflows on the default branch where possible, set default `GITHUB_TOKEN` to read-only, and disable the stale workflows through the API.
- **Effort:** S.

### F13 — Script sprawl: 334 script files, 113 npm scripts, about 45% of top-level scripts referenced by nothing I could find — low
- **Evidence:** `scripts/` has 334 files (276 top-level entries); 74 have dated/phase/backfill/one-off names; 117 of 259 top-level script files are not referenced from package.json, any workflow, run-local-pr-checks.sh or run-ratchets.mjs (upper bound: tests or other scripts may import them). 7 of 24 `verify:*` and 15 of 35 `audit:*` npm scripts are not invoked by any workflow or the local gate, including `audit:ratchets` itself, `audit:security-posture`, `audit:database-integrity`, `verify:unified-accounting`. `scripts/audit-script-inventory.mjs` forbids orphans, and that gate is currently failing on main.
- **Fix:** Run `npm run audit:ratchets` as the single CI entry point for ratchets. Move one-off repair/backfill scripts to `scripts/archive/` or delete them.
- **Effort:** S–M.

### F14 — Local feedback loop: pre-push runs the full type-check and has a documented bypass — low
- **Evidence:** scripts/setup-git-hooks.mjs installs a pre-push `tsc` gate; `.agents/memory/pre-push-typecheck-oom.md` records it running out of heap even for branch deletion and instructs `SKIP_TSC_CHECK=1`. Type-check is 44 s, build 12 s, lint 77 s with a 6 GB heap (coordinator run), so the fast loop is about 2.5 minutes; the full local gate is 1–1.5 h and must be split on a 4-core machine (SKILL.md).
- **Fix:** Skip the hook for delete-only pushes; add `npm run ci:fast` (check + lint + changed-file tests) and make it the pre-push hook.
- **Effort:** S.

### F15 — Dependency update flow is effectively off — low
- **Evidence:** .github/dependabot.yml sets `open-pull-requests-limit: 0` for npm and github-actions (security updates only); renovate.json exists with sane settings (`automerge: false`, majors need approval, minimum release age) but only 1 of the last 295 merged PRs is a dependency PR, by Dependabot; whether Renovate is installed is unverified. Security advisories were fixed by hand in #3655 (tar/minimatch).
- **Good parts:** 807 of 809 lockfile entries resolve to registry.npmjs.org (the other two are the vendored `file:vendor/secure-deepmerge`); 13 explicit overrides; `allowScripts` allow-list for install scripts; every action is pinned by SHA; harden-runner on jobs.
- **Fix:** Choose one bot. Enable grouped weekly minor/patch PRs once CI is back.
- **Effort:** S.

### F16 — Version and environment drift, minor — low
- **Evidence:** Node is consistent: `.node-version` = `.nvmrc` = 24.22.2, all 64 workflow pins 24.22.2, render.yaml `NODE_VERSION` 24.22.2. `engines.node` is `>=24.0.0` (looser than the pin). `.replit` uses `postgresql-16` while production is PostgreSQL 18 (render.yaml:6). Runner images are mixed: ubuntu-26.04 ×62, ubuntu-latest ×19, ubuntu-24.04 ×3. render.yaml describes a 512 MB starter service; live is a standard plan with a different name and build command (render.yaml:4-16). `.env.production` holds two comment lines and no secrets. `.env.example` documents 208 variables; boot-time schema validation of them is unverified.
- **Fix:** Pin `engines` to `24.x`; make render.yaml match the live service or delete it; pin one runner image.
- **Effort:** S.

---

## C. What is genuinely good

- The aggregate gate is fail-closed: `scripts/ci-check-gate.mjs` requires every lane to be explicitly selected → `success` or unselected → `skipped`, and fails if change detection did not succeed; the classifier runs everything on an unknown diff. There is no `continue-on-error` or `|| true` on a gating step in pr-checks.yml.
- Backend tests run against real PostgreSQL with migrations applied, a production-mode boot check and a no-DDL-at-boot check.
- Coverage is honest: floors are computed over all of `server/**` + `shared/**` (88% lines, 80% branches) and `client/src/**` (63% lines), not a narrowed include list, with 41 backend and 658 frontend per-file floors.
- Ratchets measure real things (company-scope review, raw fetch, route→db access, vi.mock count, i18n literals, unjournalled writes, file size) and are one-way. Source-text tests were actually removed, not hidden.
- Zero `.skip`/`.only`/`.todo`; one snapshot file.
- Security workflow: TruffleHog verified-secret scan blocks, `verify:dependency-audit` blocks on unreviewed high/critical, CodeQL SARIF gate, Semgrep baseline diff, fuzz job, zizmor and actionlint on workflows, all actions SHA-pinned.
- Migration runner: advisory lock, per-migration transaction, manifest, duplicate refusal, adoption dry-run.
- Mutation testing targets the money and authorization core with rising per-file floors.
- Node version is pinned consistently everywhere that matters.
- PR bodies are candid about what was not run, which made this audit possible.

---

## D. Score: 30 / 100

| Dimension | Weight | Score | Why |
|---|---|---|---|
| Reliability of CI | 15 | 2 | No job has started since Dec 4; 8–33% PR Checks success and 59% main certification when it did run |
| Speed / cost | 15 | 4 | 55 min wall, ~200 billable min per run, 76–81% cancelled, budget exhausted |
| Gate meaningfulness | 20 | 14 | Real DB tests, honest coverage, real ratchets, security scans; gaps in type-aware lint, test type-checking, E2E |
| Enforcement | 20 | 1 | No branch protection; 4.4% of merges on green; direct pushes; main red |
| Release safety | 15 | 4 | Deploy on every commit, migrations at start, 3 migration incidents in 4 days; runner and runbook are sound |
| Dev loop | 15 | 5 | 2.5 min fast loop is fine; full gate 1–1.5 h local, hook OOM bypass, local/CI drift |
| **Total** | 100 | **30** | |

## E. Unverified items

- Why runs moved from "budget" failures to `startup_failure` on Dec 1 (billing/plan state is not readable through this API access).
- Live Render auto-deploy setting and deploy history (Render access was denied; evidence is render.yaml's own status note and PR titles).
- Billable-minute and cost estimates beyond the measured 198 min per PR Checks run.
- Whether Renovate is installed; whether env vars are schema-validated at boot.
- Flake rate: no direct measurement; reruns are rare because pushes replace them.
- The "unreferenced scripts" counts are grep-based upper bounds.
