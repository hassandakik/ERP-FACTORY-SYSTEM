# Deployment

How the app is built, started and configured. For the release procedure and
incident handling, start at [RUNBOOK.md](../RUNBOOK.md); for the release gate,
see [production-deployment-checklist.md](production-deployment-checklist.md).

## Local development

```bash
npm ci
cp .env.example .env    # set DATABASE_URL and SESSION_SECRET
MIGRATION_CONFIRMATION=APPLY_SCHEMA_MIGRATIONS npm run db:migrate   # empty database
npm run dev
```

The dev server listens on `PORT` (default `5000`). Vite is served through
Express middleware (`server/vite.ts`), so there is no separate frontend dev
server. Full setup: [ONBOARDING.md](../ONBOARDING.md).

## Build

```bash
npm run build
```

`prebuild` first checks that `vite` and `esbuild` resolve and that the lockfile
uses the public registry (`scripts/verify-lockfile-registry.mjs`). The build then:

1. runs `vite build`, which writes the frontend to `dist/public/`;
2. runs `scripts/build-server.mjs`, which bundles `server/index.ts` with esbuild
   (ESM, Node platform) into `dist/index.js`;
3. runs `scripts/verify-server-bundle.mjs` and
   `scripts/verify-runtime-dependencies.mjs`. The second fails the build if
   anything the bundle imports is only in `devDependencies`, because deployment
   installs with `NODE_ENV=production`.

## Production start

```bash
npm start
```

`npm start` runs two processes in order:

1. `node scripts/db/migrate.mjs deploy`. It adopts a legacy database that has no
   migration history (once), then applies pending migrations, each in its own
   transaction under an advisory lock. Any failure exits non-zero, so the server
   is not started and Render keeps the previous release serving.
   `SKIP_DEPLOY_MIGRATIONS=1` skips this step.
2. `node dist/index.js`, with the `server/startupPreload.mjs` and
   `server/runtimeMemoryGuard.mjs` preloads. The preload verifies the schema
   read-only and refuses to start on a database that is behind, ahead, modified
   or never migrated. The server process never changes the schema.

Without `DATABASE_URL` (or the `PG*` variables) the server exits with
`No database configuration found`.

## Environment variables

**`.env.example` is the source of truth.** It documents every variable the
server reads, with its default and effect, grouped by area.
`npm run verify:env-docs` fails CI if code and documentation drift.

Only two variables must be set:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string. Takes priority over the individual `PG*` variables, which are the fallback for platforms that inject discrete values. |
| `SESSION_SECRET` | Signs session cookies. The process **exits** when it is missing and `NODE_ENV=production`. Keep it stable across deploys. |

Everything else has a working default. The ones worth knowing when deploying:

| Variable | Default | Why it matters |
|---|---|---|
| `NODE_ENV` | `development` | `production` enables Secure cookies and production static serving. |
| `CSRF_ENFORCE` | enforcing | `"0"` downgrades CSRF failures to warnings. In production the server refuses to start with it unless `CSRF_ALLOW_WARN_ONLY_IN_PRODUCTION=1` is also set. |
| `CAPACITOR_ENABLED` | off | Set when this server backs the mobile apps: the session cookie becomes `SameSite=None`. |
| `ENABLE_SCHEDULERS` | on | Set `false` in CI and test environments. |
| `PG_POOL_MAX` | `10` | Main connection pool ceiling. The session store has its own pool, `PG_SESSION_POOL_MAX` (default `3`). |
| `PGSSLMODE` | unset | `"disable"` turns off TLS to the database; otherwise TLS is used except for a local Replit database. |
| `BUILD_VERSION` | derived | Build label sent to clients; falls back to the first 8 characters of `RENDER_GIT_COMMIT`, then `"dev"`. |
| `SKIP_DEPLOY_MIGRATIONS` | unset | `1` skips the migration step in `npm start`. The startup schema check still runs. |

**AI features** are optional. The chatbot and AI import stay disabled unless
`OPENAI_API_KEY`, `GEMINI_API_KEY` or `XAI_API_KEY` is set.

**Emergency master-password login** needs all three of `MASTER_PASSWORD`,
`MASTER_PASSWORD_ENABLED=true` and a future `MASTER_PASSWORD_EXPIRES_AT`.
Setting the password alone does nothing. Read the Security section of
`.env.example` before enabling it.

**WhatsApp** needs no environment variables. Its instance ID and API token are
stored per company in the `whatsapp_settings` table and managed from the
settings UI (`server/services/whatsappService.ts`).

## Render

The live production service and database (read from the Render API on
2026-11-23) are listed in [RUNBOOK.md](../RUNBOOK.md#what-runs-in-production):
service `HMD SYSTEM` (`standard` plan), build command `npm ci && node build.mjs`,
health check `/api/health/ready`, auto-deploy on every `main` commit, and
database `database` (PostgreSQL 18, `basic_1gb`).

**`render.yaml` is not what is deployed.** It describes a Blueprint with a
different service and database name, plan, build command and
`autoDeployTrigger: checksPass`. Until the owner reconciles it, read it as a
proposal. The settings it proposes:

- `PG_POOL_MAX=8`, `PG_POOL_MIN=0`, `PG_SESSION_POOL_MAX=2` and a short idle
  timeout, sized for the `basic-256mb` database;
- `NODE_OPTIONS=--max-old-space-size=320` with `MEMORY_SOFT_RSS_MB=384` and
  `MEMORY_HARD_RSS_MB=448` for the 512 MB `starter` service;
- `CAPACITOR_ENABLED=true`, because the Android and iOS apps call this server
  from their own origin;
- `DATABASE_URL` from the attached database and a generated `SESSION_SECRET`.

During a rolling deploy the new instance starts before the old one drains.
Sessions live in PostgreSQL, so they survive the switch as long as
`SESSION_SECRET` is unchanged.

## CI

Pull requests run `.github/workflows/pr-checks.yml` (repository audits,
type-check, lint and format, build, backend tests in eight database shards,
frontend tests, UI and i18n checks) and `.github/workflows/security.yml`. Test
jobs use a PostgreSQL 18 service container with `CSRF_ENFORCE=0` and
`ENABLE_SCHEDULERS=false`. After merge, `.github/workflows/main-certification.yml`
certifies the exact `main` SHA.

The checks that must pass before merging are listed in
`config/pr-protection-policy.json` and explained in
`.github/RELEASE_GOVERNANCE.md`.

## Database migrations

The schema is owned by the numbered SQL files in `migrations/`. Production
applies them through `npm start` (see [Production start](#production-start)). To
review or apply them by hand:

```bash
npm run db:migrate:status          # read-only: pending migrations
MIGRATION_CONFIRMATION=APPLY_SCHEMA_MIGRATIONS npm run db:migrate
npm run db:verify                  # read-only: history, catalog and tenant probes
```

Once a migration has been applied anywhere, never edit it, not even a comment.
The runner records each file's SHA-256 and refuses to continue on a mismatch
(`Checksum mismatch for applied migration …`,
`server/schema/migrationRegistry.mjs`), so `npm start` stops before the server
starts. Add a new migration instead.

To change the schema, add a new `migrations/NNNN_description.sql`, update
`shared/schema/`, and regenerate `migrations/manifest/*.tsv` with
`npm run db:manifest` against an empty disposable database. `drizzle-kit push`
is not used. Full guide:
[database-migrations.md](../engineering/database-migrations.md).
