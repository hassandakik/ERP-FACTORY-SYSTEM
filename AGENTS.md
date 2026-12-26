# Dakzo Systems repository instructions

## Read first, before changing any file

1. Read [CONTRIBUTING.md](CONTRIBUTING.md). It lists what every pull request must meet and which check fails if you skip it.
2. Commit, then run `npm run preflight` before every push. Allow it 10 minutes. The push gate refuses a commit that has not passed.
3. Do not bypass the push gate. If you cannot run it, for example because you edit through the GitHub website or API, say so in the pull request and do not call the work finished until its checks are green.

Read and follow [.github/copilot-instructions.md](.github/copilot-instructions.md) and [.github/RELEASE_GOVERNANCE.md](.github/RELEASE_GOVERNANCE.md) before making changes.

## Mandatory fast architecture and release guard

- Applies to every human and all AI coding agents, even for “no CI checks” or a small fix. Run `npm run guard:agent` on the committed branch before pushing or publishing through GitHub's API; normal `npm run preflight` runs this first. A skipped hosted CI job is not permission to skip this local check.
- Every new application source file must stay at or below 300 physical lines. An existing file over 300 may remain the same size or shrink, never grow. This strengthens changed-file review without resetting the existing 500-line hard cap or any legacy baseline.
- Keep cohesive responsibilities, descriptive names and readable formatting. Do not increase function debt beyond the repository's existing complexity, nesting, parameter and length targets; do not hide debt by compression, duplicated code or numbered fragments.
- The fast guard uses the existing source and function ratchet against the actual merge-base. The full preflight still checks runtime dependency cycles, cross-layer edges, exact clone debt, security, tests and other repository policies. Never replace it with the fast guard or weaken its rules.
- Git hooks are not server-side enforcement. Website/API edits must use the same guard on their exact candidate, and owner merges that omit hosted checks remain unverified by those checks. The hourly read-only Repository Maintenance release audit reports missed or invalid notes for reconciliation by PR number; it cannot edit the version or merge code.

## Mandatory release versioning for every PR to main

These instructions apply to every human or AI contributor, including ChatGPT, Codex, Claude and GitHub Copilot.

- Every PR targeting `main` must add exactly one new file in `release-notes/` (one per PR, not per commit). Create it with `npm run release:note -- <patch|minor|major> "What changed, in user-facing words."`. See [release-notes/README.md](release-notes/README.md).
- Do not choose a version number and do not edit `client/src/lib/releaseHistory.json`. The build numbers the notes in the order they were merged, so PRs do not conflict over the version. Do not hard-code a version elsewhere or change native package versions solely to update the ERP version.
- Bug fixes, maintenance and small adjustments are `patch`. Backward-compatible new features are `minor`. Breaking changes or owner-approved major releases are `major`. Use the highest bump that applies to the PR.
- Never edit or delete a note that is already on `main`. The only exception is a PR that contains nothing but `npm run release:fold`.
- Another PR merging first does not change your note. Update your branch from `main` only for a real conflict or when your change depends on it.
- `npm run preflight` runs the same guard as the PR checks: `RELEASE_BASE_SHA=$(git merge-base origin/main HEAD) node --test tests/ci-release-version.node.test.mjs`. Leave version numbers out of PR titles and branch names.
- Independently of CI, the release build replays main's first-parent history after the ledger anchor. A merge without a note gets a patch using its real merge title. Prefer squash or normal PR merges (a rebase without PR boundaries is counted per landed commit). Explicit release notes remain required by preflight; don't backfill a change already represented by the automatic ledger. The release build deepens a shallow clone as needed and refuses unknown history rather than publish an incorrect version or text.
- The sidebar displays the version worked out for the checked-out build (`npm run release:version`). The release entry date and build time are not proof of a successful deployment. Keep build/cache-recovery identifiers independent.

## Mandatory shared helpers

Before writing a helper, read [docs/engineering/shared-helpers.md](docs/engineering/shared-helpers.md). It names the one shared version for company selection, dates, money, error replies, ids, paging, formatting, cards and printing.

- New or rewritten code must use the shared version. The `Shared helper rules` PR check fails on a new copy, and the aggregate PR check depends on it.
- Run `npm run audit:shared-helpers` before requesting review.
- Do not rename a copy, reword a line or edit the rules to get past the check. A real exception goes in `SHARED_HELPER_EXCEPTIONS` with a reason, owner and end date, and needs the repository owner's approval.
- Do not convert existing company, date or money code as a side effect of other work. Follow [docs/engineering/unification-plan.md](docs/engineering/unification-plan.md).

## Mandatory translations

Every screen works in English, Arabic and French. This applies to every new page, dialog, message, column, export heading and date. Read [docs/engineering/translations.md](docs/engineering/translations.md) before adding interface text.

- Show text only through a catalog key: `t("module.key")`. Add the English, Arabic and French in the same PR.
- Format dates with `@/lib/format/dates`, never with month or day names from `date-fns` or a fixed locale.
- Run `npm run audit:i18n-coverage`. The Repository Audits PR check and the push gate run it too, and it has no baseline: one untranslated text fails.
- Do not add text to `scripts/i18n-same-in-translation.json` to get past the check. It is only for words that are the same in the other language, and for codes or stored values, each with a reason.

## HMD AI connector compatibility

- Read `.github/hmd-connector-compatibility.json` and the pinned connector audit before changing API contracts, permissions, navigation or applicable business operations.
- Any applicable feature must update the matching connector operation/service contract, permission and tests, or document a reviewed non-tool exclusion. Refresh the pinned connector audit and update this repository's connector reference when contract evidence changes. Static evidence is not authorization; do not enable connector operations before their own security and rollout gates.
- The HMD connector compatibility job is part of the aggregate PR check. Do not bypass it or alter the pin solely to silence drift. Keep the two repository changes coordinated and independently reviewable.
