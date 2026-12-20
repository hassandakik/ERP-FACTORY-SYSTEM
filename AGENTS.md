# Dakzo Systems repository instructions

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

## HMD AI connector compatibility

- Read `.github/hmd-connector-compatibility.json` and the pinned connector audit before changing API contracts, permissions, navigation or applicable business operations.
- Any applicable feature must update the matching connector operation/service contract, permission and tests, or document a reviewed non-tool exclusion. Refresh the pinned connector audit and update this repository's connector reference when contract evidence changes. Static evidence is not authorization; do not enable connector operations before their own security and rollout gates.
- The HMD connector compatibility job is part of the aggregate PR check. Do not bypass it or alter the pin solely to silence drift. Keep the two repository changes coordinated and independently reviewable.
