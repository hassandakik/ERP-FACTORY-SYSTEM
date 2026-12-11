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

Run the checks in [development-checklist.md](development-checklist.md). The
fast ones are the static audits, `npm run check`, `npm run lint` and the
changed-file format check.

### Git hook (type-check gate)

`npm install` and `npm ci` run the `prepare` script
(`scripts/setup-git-hooks.mjs`), which points git at the committed hooks in
`scripts/git-hooks/`. The **pre-push** hook runs `npm run check` and blocks the
push if the type-check fails.

Bypass it once, for a work-in-progress branch that is not `main`:

```bash
SKIP_TSC_CHECK=1 git push
```
