# Onboarding

For developers new to the codebase. By the end you should have the app running
locally, know which checks a pull request must pass, and know where to read
next. End-user guides (logging in, first transaction) are in
[guides/](guides/getting-started.md).

## 1. Read these first

1. [ARCHITECTURE.md](ARCHITECTURE.md): how client, server, shared schema and
   migrations fit together, and how tenant isolation works.
2. [MODULE-MAP.md](MODULE-MAP.md): where each business module's pages, routes,
   services and schema live.
3. [guides/core-concepts.md](guides/core-concepts.md): the business vocabulary
   (companies, modes, vouchers, locations).
4. `design_guidelines.md` at the repository root: UI rules.

## 2. Run it locally

You need Node.js **24.22.2** (`.node-version` and `.nvmrc`) and PostgreSQL 16
(the version CI uses).

```bash
npm ci
cp .env.example .env    # set DATABASE_URL and SESSION_SECRET
```

Build the schema in an **empty** database from the numbered migrations. The
server never creates tables itself; it verifies the schema at startup and
refuses to start on a mismatch.

```bash
MIGRATION_CONFIRMATION=APPLY_SCHEMA_MIGRATIONS npm run db:migrate
npm run db:verify
```

Start the dev server. Client and API share one port, `5000` by default (`PORT`):

```bash
npm run dev
```

`.env.example` documents every variable the server reads. Only `DATABASE_URL`
and `SESSION_SECRET` are required; for local work and tests, also set
`ENABLE_SCHEDULERS=false`.

## 3. The checks a pull request must pass

Run what applies to your change before pushing. The full list, with the manual
functional checks, is
[engineering/development-checklist.md](engineering/development-checklist.md).

```bash
# Static contracts and ratchets: fast, need only a checkout
npm run verify:env-docs
npm run audit:type-escapes
npm run audit:doc-index
npm run audit:write-routes
npm run audit:toolchain
npm run audit:scripts

# Types, build, lint, formatting
npm run check
npm run build
npm run lint
npm run audit:lint-ratchet
npm run format:check:changed -- --base origin/main

# Tests (the backend suite needs a migrated, disposable database)
npm run test:backend:verify
npm run test:frontend
```

The ratchets (type escapes, lint warnings, coverage floors, god-file backlog)
are one-way: their numbers may fall and never rise. See
[engineering/system-quality-program.md](engineering/system-quality-program.md).
Test tiers and database setup for tests:
[engineering/testing.md](engineering/testing.md).

## 4. Making common changes

**Change the database schema.** Add a new numbered file in `migrations/`,
update the matching types in `shared/schema/`, and regenerate the catalog
manifest with `npm run db:manifest` against an empty disposable database. Never
use `drizzle-kit push`. Full guide:
[engineering/database-migrations.md](engineering/database-migrations.md).

**Add an API route.** Put it in the domain's module under `server/routes/` and
make sure that module is registered from `server/routes/applicationRoutes.ts`.
Every route needs an access rule. Generate it with
`UPDATE_ROUTE_ACCESS_MANIFEST=1 npm run test:backend -- tests/route-access-manifest.test.ts`,
then review what it wrote to `config/route-access-manifest.json`, and check
with `npm run verify:route-access-coverage`. See
[security/manifest-driven-access-consolidation.md](security/manifest-driven-access-consolidation.md).
Stock changes must go through `adjustInventory()` in `server/inventoryHelper.ts`.

**Add a page.** Export it lazily from `client/src/lazyPages.ts` and add the
route to its shell's route table:

| Shell | Route table | Navigation |
|---|---|---|
| ERP | `client/src/routes/ErpRoutes.tsx` | `client/src/app/erpPageRegistry.ts` |
| Factory | `client/src/components/FactoryRoutes.tsx` | `client/src/components/FactorySidebar.tsx` |
| POS | `client/src/routes/PosRoutes.tsx` | `client/src/app/usePosNavigationItems.ts` |
| Properties | `client/src/app/PropertiesRoutes.tsx` | `client/src/components/PropertiesSidebar.tsx` |

Then update the shell's route registry in [navigation/](navigation/) and the
command palette (`client/src/components/CommandPalette.tsx`).

**Add or change a doc.** Current behaviour goes in a topic subfolder of `docs/`
and must be linked from [README.md](README.md); a report on finished work goes
in `docs/archive/<programme>/`. Classify every new doc in
`config/doc-index.json` as `reference` or `record`; `npm run audit:doc-index`
fails otherwise.

## 5. Where to go next

- [docs/README.md](README.md): every current document, by topic.
- [RUNBOOK.md](RUNBOOK.md): how production is deployed and operated.
- [engineering/api-quickstart.md](engineering/api-quickstart.md): calling the API.
- [operations/troubleshooting.md](operations/troubleshooting.md): common local and build failures.
