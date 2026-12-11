# CI Workflow Simplification Implementation Plan

> **For agentic workers:** Use the executing-plans and subagent-driven-development skills to implement the approved tasks, with isolated file ownership and a final independent review.

**Goal:** Reduce irrelevant PR check rows and repeated work while preserving all required checks and unique test coverage.

**Architecture:** Keep required PR checks available on every PR to `main`; group related domain contracts; separate maintenance, release, and post-merge jobs from PR workflows. Share reliable change classification and reuse builds only within the same workflow run and exact source revision.

**Tech stack:** GitHub Actions, Node.js, node:test, PostgreSQL, actionlint, zizmor.

**Spec:** The approved ten-phase scope below. Starting revision: `2183b7453a74e64c0015c77dfb779f69721da14a`. Branch: `refactor/ci-workflow-simplification`.

## Global constraints

- Work on this one branch; deliver a reviewable pull request.
- Preserve the ten live required contexts: `Check / Build / Lint / Test`, `Secret scan`, `Dependency audit`, `Focused security readiness`, `Analyze JavaScript / TypeScript`, `Semgrep CE new-findings gate`, `Dependency Review`, `actionlint`, `zizmor`, and `Classified untranslated-text audit`.
- Preserve backend sharding, coverage thresholds, migration verification, offline database checks, security boundaries, runner hardening, and immutable action pins.
- Do not alter application behavior, accounting, inventory, permissions, production data, branch protection, or Render deployment settings.
- Unknown or incomplete changed-file information must run affected checks or explicitly fail; it must never silently skip protection.
- A selected core lane must succeed. Missing selections, failed dependencies, cancellations, and unexpected skipped lanes must fail the aggregate gate.
- Reuse only artifacts produced by the same workflow run and source SHA. Never consume an untrusted PR artifact in a privileged post-merge job.
- Claim measured check counts and verification outcomes only. Runner-time savings remain projections until comparable hosted runs exist.

## Review focus

1. API errors after the first page, renamed files, empty PR responses, and API caps must not narrow test selection.
2. Manual dispatch must retain all unique commands moved out of historical phase jobs.
3. Dependency failures must fail required contexts instead of turning them into accepted skips.
4. Domain consolidation must preserve PostgreSQL version, environment flags, focused frontend/backend coverage, and formatting checks.
5. Reused builds must match the current source revision and contain the same build outputs that backend boot and verification consume.

## Approved phases

### Task 1: Inventory jobs, triggers, dependencies, and required checks

**Files:** Existing workflows and `config/pr-protection-policy.json`; final record in `docs/operations/ci-workflow-guide.md`.

**Interfaces:** Establish the exact source revision, live context list, and old-to-new job mapping consumed by all later tasks.

- [x] Read all affected workflows and their test/config references.
- [x] Record live ruleset contexts and current PR job counts, including matrix expansion.
- [x] Record unique test commands and special database environments before moving jobs.
- [x] Verify: compare the inventory with parsed YAML and live GitHub ruleset data; expected no unmapped required context or unique test.

### Task 2: Remove duplicate full validation wrappers

**Files:** `phase-contracts.yml` replacement, `pr-checks.yml`.

**Interfaces:** Core classification selects type/build lanes for their dependencies; domain jobs retain focused tests that cross core lane boundaries.

- [x] Retain a coverage manifest of unique commands before editing.
- [x] Remove repeated full typecheck/build/frontend jobs from the historical phase workflow.
- [x] Retain manual equivalents and every unique formatting or database check.
- [x] Verify the old/new command mapping and actionlint; expected no unique command lost.

### Task 3: Replace historical phase jobs with functional contracts

**Files:** `.github/workflows/domain-contracts.yml`; remove `.github/workflows/phase-contracts.yml`.

**Interfaces:** Functional offline, stock-transfer, and intercompany job groups; union of existing dependency paths.

- [x] Merge offline phase 8/9 command/path unions, preserving the two additional boundary tests.
- [x] Group offline acceptance, snapshots, writer fences, and release contracts under their functional workflow.
- [x] Combine stock-transfer focused checks and disposable PostgreSQL certification without changing their environment assumptions.
- [x] Replace the historical hardcoded intercompany branch condition with functional dependency paths and manual selection.
- [x] Verify YAML, focused contracts, and command retention; expected equivalent or broader coverage.

### Task 4: Separate PR, post-merge, scheduled, and manual events

**Files:** PR, security, E2E, native, nightly, and new event-specific workflows.

**Interfaces:** Required producers keep their exact names; moved jobs retain commands, permissions, schedule, and manual entry points.

- [x] Move transactional browser, query-safety, and Factory theme jobs to post-merge validation.
- [x] Move MSIX packaging to desktop release and line-count reporting to manual maintenance.
- [x] Move full Semgrep audit, Scorecards, and backup rehearsal to their maintenance workflows.
- [x] Preserve PR business journeys, realtime checks, mutation checks, and native validation.
- [x] Verify event/job inventory and actionlint; expected no release/manual-only job in a PR workflow.

### Task 5: Share reliable change detection

**Files:** `scripts/ci-classify-changes.mjs`, `scripts/ci-check-gate.mjs`, node tests, `pr-checks.yml`.

**Interfaces:** Classifier emits six core selections plus `i18n`, `rtl`, and `mobile`; gate consumes explicit selections and job results.

- [x] Write failing behavior tests for docs/client/server/migrations/CI paths, unknown and empty input, and gate failure/skip cases.
- [x] Reuse `changedFilesForEvent` for API pagination, renames, and size-cap fallback.
- [x] Replace separate core/UI API fetches with one classifier job.
- [x] Make the required i18n context fail explicitly if classification fails or produces invalid output.
- [x] Verify node tests; expected all selections remain conservative and invalid states fail.

### Task 6: Separate bot automation from PR validation

**Files:** `bots.yml`, new repair-intake workflow, existing repair/Pullfrog references.

**Interfaces:** Dependabot inspection stays read-only; auto-merge revalidates the exact head; repair intake never executes triggering source.

- [x] Keep Dependabot inspection and authorized queueing in their PR workflow.
- [x] Move workflow-run/manual repair intake to a non-PR workflow.
- [x] Preserve workflow names referenced by event subscriptions and update affected references.
- [x] Verify token-boundary tests and zizmor; expected no new privileged PR execution.

### Task 7: Evaluate build reuse and dependency caches

**Files:** Existing PR/Main workflows and measured GitHub run evidence; CI guide.

**Interfaces:** Runner timing and the current parallel graph determine whether reuse is an improvement.

- [x] Measure producer setup/install/build and backend build steps on two completed PRs and the exact-baseline main run.
- [x] Test a same-run artifact reuse implementation, then compare its dependency ordering against measured cost.
- [x] Reject the experiment: 8–13 second builds do not justify serializing setup/install, which is estimated to add 47–60 seconds per shard before transfer.
- [x] Retain independent shard builds and lockfile-based npm download caches with fresh `npm ci`.
- [x] Keep shared installations within consolidated domain jobs; retain separate browser and Capacitor builds with distinct modes.
- [x] Verify Main Certification is byte-for-byte unchanged from baseline. Document the decision and avoid a hosted speedup claim.

### Task 8: Reconcile protection policy and enforce skip safety

**Files:** `config/pr-protection-policy.json`, protection verifier/tests, CI guide.

**Interfaces:** The policy matches the observed ten live contexts; required producers remain always discoverable on PRs.

- [x] Correct the stale classification of `Dependency Review` as retired.
- [x] Verify required context producers and absence of workflow path filters on required checks.
- [x] Run the aggregate gate's negative status matrix, including missing outputs and selected skipped jobs.
- [x] Verify policy script and workflow security tests; expected no weakening of live protection.

### Task 9: Compare coverage, job counts, and work

**Files:** CI guide and validation evidence.

**Interfaces:** Baseline inventory and final parsed workflows produce reproducible before/after counts.

- [x] Compare every unique test/suite against its destination.
- [x] Count PR job rows with matrix expansion and distinguish legitimate conditional skips.
- [x] Record retained parallel builds, reduced domain installations, and structural savings separately from hosted duration.
- [ ] Verify a draft PR's checks and investigate failures attributable to this change.

### Task 10: Certify and deliver the branch

**Files:** CI guide, plan status, complete branch.

**Interfaces:** Independent review receives the full diff, constraints, and validation evidence.

- [ ] Run actionlint, zizmor, focused behavioral tests, protection checks, relevant repository audits, and formatting.
- [x] Verify `Main Certification` remains exact-SHA/post-merge and Render configuration is unchanged.
- [x] Complete independent review and address material findings.
- [ ] Commit and push the single branch; open/update a reviewable PR with measured results and any remaining hosted limitations.

## Implementation decisions and outcomes

Updated during execution. A phase is marked complete only after its concrete checks are recorded.

### Decisions recorded during implementation

- Preserve focused domain backend/browser tests even when present in global test configs: their triggers differ, so removing them would reduce coverage.
- Keep independent shard builds after measured timing invalidated the shared-artifact proposal. The tradeoff is retaining about 1.5 aggregate runner minutes of build work to preserve parallel setup and avoid new transfer/dependency costs.
- Move the static protection verifier into required Repository Audits and parse actual YAML with pinned development dependency `yaml@2.9.1`. This removes one check row while enforcing exact producer names and real event properties.
- Preserve the live `Dependency Review` requirement and strengthen the read-only governance audit; do not modify branch protection.
- Apply a formatting-only change to the 156-line voucher route file because the newly reachable intercompany contract exposed existing wrapping debt. No routing tokens or behavior changed.
- Report 45 ordinary expanded PR job rows rather than the earlier unverified 30–35 estimate. Keeping protections determines the final count.

Hosted validation and branch delivery status are recorded in the pull request. The committed plan captures the implementation and local review; the PR records the final executed head without restarting CI for a documentation-only status edit.
