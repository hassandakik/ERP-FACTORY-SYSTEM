# Repository instructions for AI coding agents

Before changing any file, read [CONTRIBUTING.md](../CONTRIBUTING.md). Before every push, run `npm run preflight` and fix what fails.

This is a production ERP repository. Changes can affect accounting, inventory, vouchers, authentication, company isolation, migrations, exports, and operational workflows.

For bug-fix work, prefer evidence-driven, minimal repairs. Reproduce the failure when possible, identify root cause, add a focused regression test, and keep unrelated cleanup out of the patch.

Do not weaken or bypass existing CI ratchets, coverage thresholds, security checks, type checks, lint rules, god-file boundaries, company-scope checks, migration verification, or test suites to make a change pass. Do not introduce blanket `any`, `@ts-ignore`, broad test skips, or ignored errors as shortcuts.

Treat accounting formulas, inventory quantities/valuation, voucher posting, authentication/authorization, RLS/company isolation, destructive operations, and database migrations as high-risk. Only change these when the task specifically requires it and there is focused verification proving the intended behavior.

Use existing repository commands and CI contracts as the validation source of truth. For TypeScript/source changes, run `npm run check` and relevant lint/tests. For database-sensitive behavior, use the PostgreSQL-backed verification path. Preserve existing behavior unless the issue explicitly identifies that behavior as defective.

AI-authored changes must be delivered through a reviewable branch and pull request. Never push directly to `main`, merge your own PR, alter branch protection, or reduce required review/check coverage. The one exception is the owner's standing approval for Claude to merge its own PRs after every check passes, under "Merging" in [CLAUDE.md](../CLAUDE.md).

## Architecture optimization guardrails

The mandatory fast guard rejects new application files above 300 lines and growth of existing oversized files, regardless of hosted CI. Respect the existing 500-line hard cap. Run `npm run guard:agent` before publishing a committed candidate; normal preflight runs it first. Prefer cohesive responsibilities and descriptive names; do not compress code or create arbitrary numbered fragments. Do not increase function complexity, runtime cycles, cross-layer runtime imports or exact duplicate debt. Preserve business calculations, route order, permissions and transactions. Review census findings and add behavioral evidence before refactoring sensitive paths. Never refresh golden snapshots simply to pass a refactor. Name modules after their responsibility: no `PartN`/`StepN`/`SectionN`/`HelperN` files and no names built by gluing a function name onto a file name. Moving, renaming or reformatting a function keeps its existing debt in the architecture ratchet; changing it does not. A justified exception goes in the `architecture-exceptions` section of `config/ratchets.json` (one file, one metric, justification, owner, a different reviewer, expiry within 180 days), never as a pattern. See `docs/engineering/architecture-optimization-program.md`.

## Mandatory shared helpers

Use the shared version of each common helper listed in [docs/engineering/shared-helpers.md](../docs/engineering/shared-helpers.md). The `Shared helper rules` PR check fails on new copies. See [AGENTS.md](../AGENTS.md).

## Mandatory product versioning

Follow the release versioning rules in [AGENTS.md](../AGENTS.md). Every PR to main must add exactly one new file in `release-notes/`, created with `npm run release:note`. The build works out the version number, so never choose one, edit `client/src/lib/releaseHistory.json` or hard-code the sidebar version. The release note test must pass before review.
