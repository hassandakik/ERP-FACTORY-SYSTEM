# Dakzo Systems repository instructions

## Read first, before changing any file

1. Read [CONTRIBUTING.md](CONTRIBUTING.md). It lists what every pull request must meet and which check fails if you skip it.
2. Commit, then run `npm run preflight` before every push. Allow it 10 minutes. The push gate refuses a commit that has not passed.
3. Do not bypass the push gate. If you cannot run it, for example because you edit through the GitHub website or API, say so in the pull request and do not call the work finished until its checks are green.

Read and follow [.github/copilot-instructions.md](.github/copilot-instructions.md) and [.github/RELEASE_GOVERNANCE.md](.github/RELEASE_GOVERNANCE.md) before making changes.

## Mandatory release versioning for every PR to main

These instructions apply to every human or AI contributor, including ChatGPT, Codex, Claude and GitHub Copilot.

- Before starting, sync with current `main` and read `client/src/lib/releaseHistory.json`. Its first entry is the authoritative displayed ERP version. Do not hard-code a version elsewhere or change native package versions solely to update the ERP version.
- Every PR targeting `main` must prepend exactly one release entry (not one per commit), with a unique higher semantic version, date (YYYY-MM-DD), and concise user-facing change notes. Keep all previously released entries unchanged and in order.
- Bug fixes, maintenance, and small adjustments: increment PATCH (3.0.0 → 3.0.1). Backward-compatible new features: increment MINOR and reset PATCH (3.0.1 → 3.1.0). Breaking changes or owner-approved major releases: increment MAJOR and reset MINOR and PATCH (3.1.0 → 4.0.0).
- If another PR is merged first, update your branch from current main, preserve its release entry, and choose the next unused version for your PR. Do not reuse or decrease a version. Use the highest required bump for the combined changes in the PR.
- Run `RELEASE_BASE_SHA=$(git rev-parse origin/main) node --test tests/ci-release-version.node.test.mjs` before requesting review. The required PR checks include the same version guard. Report the proposed version and test results in the PR.
- The sidebar automatically displays the version from the checked-out build. The release entry date and build time are not proof of a successful deployment. Keep build/cache-recovery identifiers independent.

The automatic release recovery job (`recover` in `.github/workflows/repo-maintenance.yml`) runs every 10 minutes, and on manual dispatch with `only: release-recovery`, to recover missing entries after skipped CI. It does not replace the normal PR versioning policy. Recovery uses commit subjects and defaults to patch bumps unless the subject starts with conventional feat syntax. The sidebar shows only the release version; the release information dialog shows the build commit.

## Mandatory shared helpers

Before writing a helper, read [docs/engineering/shared-helpers.md](docs/engineering/shared-helpers.md). It names the one shared version for company selection, dates, money, error replies, ids, paging, formatting, cards and printing.

- New or rewritten code must use the shared version. The `Shared helper rules` PR check fails on a new copy, and the aggregate PR check depends on it.
- Run `npm run audit:shared-helpers` before requesting review.
- Do not rename a copy, reword a line or edit the rules to get past the check. A real exception goes in `SHARED_HELPER_EXCEPTIONS` with a reason, owner and end date, and needs the repository owner's approval.
- Do not convert existing company, date or money code as a side effect of other work. Follow [docs/engineering/unification-plan.md](docs/engineering/unification-plan.md).

## HMD AI connector compatibility

- Read `.github/hmd-connector-compatibility.json` and the pinned connector audit before changing API contracts, permissions, navigation or applicable business operations.
- Any applicable feature must update the matching connector operation/service contract, permission and tests, or document a reviewed non-tool exclusion. Refresh the pinned connector audit and update this repository's connector reference when contract evidence changes. Static evidence is not authorization; do not enable connector operations before their own security and rollout gates.
- The HMD connector compatibility job is part of the aggregate PR check. Do not bypass it or alter the pin solely to silence drift. Keep the two repository changes coordinated and independently reviewable.
