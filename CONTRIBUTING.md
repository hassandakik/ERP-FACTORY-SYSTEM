# Read this before you change any code

This applies to everyone: people, Claude, Codex, ChatGPT, Copilot. A pull request that skips a step here fails its checks.

## Before the first edit

1. Start from the current `main`: `git fetch origin main && git merge origin/main`.
2. Use the Node version in `.nvmrc`, then run `npm ci`. This also installs the push gate.
3. Read [AGENTS.md](AGENTS.md). It holds the full rules for versions, shared helpers and the HMD connector.

## While you work

| Rule | Check that fails if you skip it |
| --- | --- |
| Add **one** release note: `npm run release:note -- patch "What changed."` (`minor` for a new feature). Do not pick a version number or edit `releaseHistory.json`; the build does that. | Enforce ERP version and immutable release history |
| Use the shared helper instead of writing a new one ([list](docs/engineering/shared-helpers.md)). | Shared helper rules |
| Everything a screen shows must exist in English, Arabic and French ([how](docs/engineering/translations.md)). | Repository Audits (Translation coverage) |
| Update the tests when you change what a screen or route does. Run the tests for the area you touched. | Frontend Tests, Backend / Database Tests |
| No `any`, no `@ts-ignore`, no lint warnings. Tests are type-checked too. | Type-check, Lint / Format, Repository Audits |
| Format the files you changed with Prettier. | Format changed source files |
| New application files ≤300 lines; existing oversized files must never grow. Do not add function debt or bypass the existing 500-line cap. | Mandatory agent guard, Source file line policy, Architecture census |
| Every new route needs an entry in `config/route-access-manifest.json`. | Route access declaration coverage |
| Every new page under `docs/` needs a link in `docs/README.md` and an entry in `config/doc-index.json`. | Documentation state index |
| If you change API contracts, permissions or navigation, follow the HMD section of [AGENTS.md](AGENTS.md). | HMD connector compatibility |

Never skip, weaken or delete a check or test to get a pass.

## Before you push

Commit, then run:

```bash
npm run preflight
```

It first runs `npm run guard:agent` (source size, changed-function debt and the release note). Then it runs the existing quick checks for the files you changed and takes about 3 to 5 minutes for code. `git push` runs the same command and refuses to push if it fails. A commit that already passed is not checked twice.

Preflight does **not** run the full test suites, the build, the browser checks or the HMD connector comparison. GitHub runs those, so a pass here is not a promise of a green pull request. Do not merge while a check is red.

Use the fast guard even when hosted CI is deferred. This does not certify the release or change the GitHub branch protection policy. A GitHub website/API change bypasses local hooks; run the guard on the exact committed candidate before publishing.
