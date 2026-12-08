# ERP / POS System

A comprehensive, multi-company **ERP and POS platform** for warehouse
management, inventory, and financials — with container tracking, factory
production, property rentals, offline-capable point of sale, and an AI
chatbot for querying ERP data.

It is a full-stack TypeScript application (React frontend + Express API +
PostgreSQL) that also ships as native mobile apps via Capacitor.

## Tech stack

| Layer | Technologies |
|-------|--------------|
| Frontend | React 19, TypeScript, Vite, TanStack Query, react-hook-form + Zod, wouter, shadcn/ui (Tailwind + Radix) |
| Backend | Express.js, TypeScript, Drizzle ORM, `pg`, Zod validation |
| Database | PostgreSQL |
| Auth / security | Passport (local), WebAuthn, Helmet, CSRF enforcement, rate limiting, per-tenant isolation |
| Offline | Dexie.js (IndexedDB) with a sync engine and draft autosave |
| Mobile / desktop | Capacitor (Android/iOS), Electron desktop |

## Prerequisites

- Node.js **24.22.2** (see `.node-version`)
- A PostgreSQL database

## Getting started

```bash
# 1. Install dependencies
npm ci

# 2. Configure environment
cp .env.example .env
# then edit .env and set DATABASE_URL and SESSION_SECRET

# 3. Build the schema in an EMPTY database from the numbered migrations
#    (see docs/engineering/database-migrations.md); the server never creates tables itself.
MIGRATION_CONFIRMATION=APPLY_SCHEMA_MIGRATIONS npm run db:migrate

# 4. Start the dev server (client + API on http://localhost:5000)
npm run dev
```

The schema is owned by the numbered SQL files in `migrations/` and changed only
by `npm run db:migrate` (explicit confirmation required). Server startup verifies
the schema read-only and refuses to start on a mismatch; it never creates or
alters tables. Existing databases created by the old startup DDL are adopted
once with `npm run db:adopt`. `drizzle-kit push` is not used anywhere. See
[docs/engineering/database-migrations.md](docs/engineering/database-migrations.md).

### Environment variables

`.env.example` documents every variable the server reads, with defaults and
effects. Only two must be set:

| Variable | Purpose |
|----------|---------|
| `DATABASE_URL` | PostgreSQL connection string |
| `SESSION_SECRET` | Signs sessions; the server exits without it in production |

Everything else has a working default — `NODE_ENV`, `PORT` (`5000`),
`CSRF_ENFORCE` (`0` = warn-only, otherwise hard 403), pool sizing, alert
thresholds, and the optional AI and container-tracking provider keys.
`npm run verify:env-docs` fails CI if a new variable is added without
documenting it.

## Common scripts

| Command | What it does |
|---------|--------------|
| `npm run dev` | Run client + server in development |
| `npm run build` | Production build (client bundle + server bundle) |
| `npm start` | Run the production build |
| `npm run check` | TypeScript type-check (`tsc --noEmit`) |
| `npm run lint` | ESLint over `client/`, `server/`, `shared/` |
| `npm run format` | Prettier write |
| `npm test` | Backend + frontend test suites (Vitest) |
| `npm run test:backend` / `npm run test:frontend` | Run one suite |
| `npm run db:migrate` / `db:migrate:status` / `db:verify` | Apply / inspect / verify schema migrations (see docs/engineering/database-migrations.md) |
| `npm run db:adopt` | Read-only adoption plan for an existing database without migration history |
| `npm run verify:env-docs` | Check `.env.example` covers every env var the server reads |
| `npm run verify:dependency-audit` | Fail on unreviewed high/critical production vulnerabilities |
| `npm run audit:coverage-ratchet` | Report coverage floors that measured coverage has outgrown |
| `npm run verify:runtime-dependencies` | Check everything production imports is in `dependencies` |
| `npm run audit:type-escapes` | Per-file ratchet on `any` and compiler suppressions |
| `npm run audit:write-routes` | Ledger and stock write routes with no test naming them |
| `npm run audit:doc-index` | Docs classified, records archived, documented figures still true |
| `npm run audit:toolchain` | One Node version across every file that states one |
| `npm run audit:scripts` | Every wired verification script passes; orphans only decrease |

## Project layout

```
client/src/        Frontend
  pages/           Screens, grouped by domain (factory/, pos/, properties/, …)
  components/      Shared UI primitives (shadcn/ui)
  contexts/        React contexts (company, currency, mode, …)
  hooks/           Reusable hooks
  lib/             API clients, utilities, offline logic
server/            Express API
  routes/          HTTP routes, grouped by domain (factory/, containers/, …)
  services/        Domain services (accounting, audit, security, …)
  lib/             Helpers (PDF, dates, request context, …)
  middleware/      Request logging, security, bandwidth diagnostics
shared/            Code shared between client and server
  schema/          Drizzle database schema — source of truth for DB + types
migrations/        SQL migrations
tests/             Vitest suites (backend + tests/ui frontend)
docs/              Documentation (start at docs/README.md)
```

## Dependency classification

Deployment runs `npm ci` with `NODE_ENV=production`, which **omits
`devDependencies`**. Anything production touches must therefore be in
`dependencies`:

- **Runtime** — every package the server bundle statically imports. The bundle
  is built with `packages: "external"`, so each import is a real resolution
  against `node_modules`. This includes `vite` and `nanoid`, because
  `server/index.ts` statically imports `server/vite.ts`; they load on boot even
  though the dev server never starts in production.
- **The `--import` preload bridges** in `npm start`. Node loads these from
  source before the bundle, so a missing package there kills the process before
  the server exists.
- **Build tooling** — `vite`, `esbuild`, `tailwindcss`, `postcss`,
  `autoprefixer`, `@vitejs/plugin-react`, `@tailwindcss/typography`. The
  deployment builds from source, so these are needed there too.

`devDependencies` is for things only CI and local development run: test
runners, linters, formatters, and `@types/*`.

`npm run verify:runtime-dependencies` enforces the split and runs as the last
step of `npm run build`, so a misclassification fails the deploy instead of the
boot. It reads esbuild's metafile rather than grepping the bundle — the output
embeds source text containing import statements inside template literals.

## Architecture notes

- **Full-stack TypeScript** — types flow from the Drizzle schema in
  `shared/schema/` through the API to the frontend.
- **Multi-tenancy** — `erp`, `factory`, and `properties` company types with
  isolated data and API namespaces, sharing a common accounting core.
- **Offline-first POS** — IndexedDB via Dexie with conflict resolution and
  autosaved drafts.
- **Centralized inventory mutations** — all stock changes route through a
  single `adjustInventory` helper with row-level locking and cost
  calculation for integrity.

## Continuous integration

GitHub Actions. The checks a PR must pass before merging are listed in
`config/pr-protection-policy.json` and explained in
`.github/RELEASE_GOVERNANCE.md`.

- **PR Checks** (`.github/workflows/pr-checks.yml`), on PRs to `main`.
  *Repository Audits* always runs. *Detect Changes* starts the type-check,
  lint, build and test jobs only when the PR touches the files they cover, so
  a docs-only PR skips them. If it
  cannot read the PR's changed files, it fails instead of skipping CI.
  - *Repository Audits*: env-doc coverage and the static ratchets (type
    escapes, doc index, write-route coverage, toolchain coherence, script
    inventory, UI unification, route-access coverage, raw SQL). They need only
    a checkout, so a baseline moved the wrong way fails in seconds.
  - *Type-check*, *Lint / Format*, *Build*.
  - *Backend / Database Tests* in eight shards. Each builds a PostgreSQL 18
    database from `migrations/`, boots the built app against it, then runs its
    shard with coverage. *Backend Coverage Thresholds* merges the shards and
    runs `npm run audit:coverage-ratchet`.
  - *Frontend Tests*, plus *Migrations (fresh install, adoption, no-DDL boot)*.
  - `Check / Build / Lint / Test` is the single required gate over these jobs.
    The i18n, RTL / accessibility, mobile, workflow-lint (actionlint, zizmor)
    and source-size checks run in the same workflow.
- **Security** (`.github/workflows/security.yml`): dependency audit, TruffleHog
  secret scan, CodeQL, Semgrep and input fuzzing. The audit gate fails on any
  high or critical vulnerability in production dependencies unless it carries
  a written, dated exception in `scripts/verify-dependency-audit.mjs`.
- **Main Certification** (`.github/workflows/main-certification.yml`), after
  merge: re-verifies the exact `main` SHA, including the API smoke sweep.

Every ratchet is one-way: the number it guards may fall and never rise.
Coverage floors live in `config/coverage-thresholds.json`, as a global floor
per suite plus per-file floors on the modules where a regression costs most
(posting, inventory costing, tenant isolation).
`npm run audit:coverage-ratchet` reports floors that measured coverage has
outgrown.

## Documentation

| Doc | Read it to |
|-----|------------|
| [Architecture](docs/ARCHITECTURE.md) | Understand how client, server, schema and migrations fit together |
| [Onboarding](docs/ONBOARDING.md) | Get a development environment running and learn the PR checks |
| [Module map](docs/MODULE-MAP.md) | Find where a business module's pages, routes, services and schema live |
| [Runbook](docs/RUNBOOK.md) | Deploy, verify, roll back and respond to incidents in production |
| [Documentation index](docs/README.md) | Browse every current document by topic subfolder |

Finished work (phase write-ups, completion records, dated audits) lives in
`docs/archive/` and is history, not reference; `npm run audit:doc-index`
enforces the split.

## License and copyright

Copyright © 2026 HMD International Group. All rights reserved.

This is **proprietary and confidential** software. No license is granted to
use, copy, modify, merge, publish, distribute, sublicense or sell it, in whole
or in part, without the prior written permission of HMD International Group.
Unauthorized copying, distribution or use, via any medium, is strictly
prohibited.

The software is provided "as is", without warranty of any kind. See
[LICENSE](LICENSE) for the full terms; the `"license": "UNLICENSED"` field in
`package.json` reflects the same restriction.
