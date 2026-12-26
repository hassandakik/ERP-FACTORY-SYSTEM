# Contributing

Setting up, running the app and the step-by-step for common changes (schema,
API route, page, doc) are in [ONBOARDING.md](../ONBOARDING.md). Where each
module lives is in [MODULE-MAP.md](../MODULE-MAP.md). This page holds the
conventions that apply to every change.

## Code conventions

- **TypeScript everywhere.** No plain JS in `client/`, `server/` or `shared/`.
- **No `any` and no compiler suppressions.** `npm run audit:type-escapes`
  fails on a single one; there is no baseline to raise.
- **Shared types come from `@shared/schema`.** Import from there in both client
  and server, never from an individual file under `shared/schema/`.
- **Schema changes are migrations.** Add a numbered file in `migrations/` and
  update `shared/schema/`. The server never changes the schema, and an applied
  migration is never edited. See
  [database-migrations.md](database-migrations.md).
- **Every route has an access rule** in `config/route-access-manifest.json`.
  See [manifest-driven-access-consolidation.md](../security/manifest-driven-access-consolidation.md).
- **Stock moves only through `adjustInventory()`** in `server/inventoryHelper.ts`.
- **Factory routes** use the `/api/factory/` prefix and live in
  `server/routes/factory/` and `server/routes/factory/factoryRoutes.ts`.
- **Command palette entries are partly hard-coded** in
  `client/src/components/CommandPalette.tsx`. Add new pages there by hand.
- Put `data-testid` attributes on interactive and meaningful display elements.
- Follow [dead-code-prevention.md](dead-code-prevention.md): delete code you
  stop using instead of renaming or commenting it out.

## Before you push

Commit, then run `npm run preflight`. It runs the quick checks that the changed
files need. The rules it enforces are summarised in
[CONTRIBUTING.md](../../CONTRIBUTING.md). The slower checks are in
[development-checklist.md](development-checklist.md).

### Git hook (preflight gate)

`npm install` and `npm ci` run the `prepare` script
(`scripts/setup-git-hooks.mjs`), which points git at the committed hooks in
`scripts/git-hooks/`. The **pre-push** hook runs `npm run preflight` and blocks
the push if a check fails. It does not repeat the run for a commit that already
passed.

Claude Code sessions also turn the hook on at start, show CONTRIBUTING.md before
the first file edit, and refuse a push that skips the hook. This is set up in
`.claude/settings.json` and `scripts/claude-session-gate.mjs`. Hooks do not run
for changes made through the GitHub website or API; only required checks on
`main` can stop those.

The owner can skip the remaining full preflight once, for a work-in-progress branch that is not
`main`. This override cannot skip the fast changed-file and release-note guard:

```bash
SKIP_TSC_CHECK=1 git push
```

The fast guard compares committed application source against the actual merge-base, rejects new files above 300 lines and growth of already oversized files, and uses the existing changed-function debt rules and per-PR release-note test.
