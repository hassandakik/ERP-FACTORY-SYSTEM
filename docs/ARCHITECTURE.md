# Architecture

How the codebase fits together. For where each business module lives, see
[MODULE-MAP.md](MODULE-MAP.md); for getting a development environment running,
see [ONBOARDING.md](ONBOARDING.md); for operating production, see
[RUNBOOK.md](RUNBOOK.md).

## Overview

Full-stack TypeScript monorepo. One Express server handles the REST API, the
WebSocket channel and the built frontend. There is no separate frontend
deployment: `npm run build` produces everything and `npm start` runs it.

```
client/   → React frontend (Vite)
server/   → Express backend (tsx in development, esbuild bundle in production)
shared/   → Drizzle schema, Zod schemas and types used by both sides
migrations/ → numbered SQL files; the only owner of the database schema
```

```
shared/schema  ──► Drizzle table definitions + Zod insert schemas + TypeScript types
      │
      ├──► server/  Drizzle ORM + pg pool → storage modules and services → route handlers → JSON API
      │
      └──► client/  insert schemas for form validation (zodResolver)
                    TanStack Query fetches /api/* at runtime
```

## Companies, shells and tenancy

Every row belongs to a company. A user can belong to several companies and
switches between them; the active company is held in the server session, never
taken from the request body. Company types are defined in
`shared/schema/common.ts`: `erp`, `factory`, `factory_v2`, `properties`,
`supplier_partner` and `retail`.

The frontend renders one of four shells, chosen in
`client/src/app/AuthenticatedApp.tsx`:

| Condition | Shell |
|---|---|
| User role is `POS` | `client/src/app/PosShell.tsx` |
| Properties company on a Properties route | `client/src/app/PropertiesShell.tsx` |
| Factory or Factory V2 company, or a Factory route | `client/src/app/FactoryShell.tsx` |
| Everything else (ERP, Supplier Partner, Retail) | `client/src/app/ErpShell.tsx` |

Tenant isolation has two layers:

1. **Application.** `registerTenantIsolationBoundary` in
   `server/routes/tenantBoundaryRegistrar.ts` is registered ahead of every API
   registrar. The access boundary
   (`server/security/access/manifestAccessBoundary.ts`) reads each route's
   declared rule from `config/route-access-manifest.json`, resolves the active
   company from session and company-role state, rejects forged company IDs, and
   enforces the route's role, permission keys and named policies. See
   [security/manifest-driven-access-consolidation.md](security/manifest-driven-access-consolidation.md).
2. **Database.** The baseline migration enables and **forces row-level
   security** on the high-risk tenant tables, including `vouchers`,
   `voucher_entries`, `customers`, `ledger_accounts`, `bank_accounts`,
   `fixed_assets`, `stock_groups`, `stock_items` and `inventory`. `server/db.ts`
   binds `app.current_company_id` on each pooled connection from the request's
   tenant context, so a query without tenant context is denied rather than
   seeing every company.

## Frontend (`client/src/`)

- **Routing.** `wouter`. Pages are lazy-loaded through `client/src/lazyPages.ts`;
  each shell owns its route switch.
- **Data.** TanStack Query with array query keys and a shared default fetcher.
  Mutations use `apiRequest` from `client/src/lib/queryClient.ts` and invalidate
  the cache on success. A WebSocket (`server/wsServer.ts`) pushes change
  signals, so other users' screens refresh without a reload.
- **Forms.** `react-hook-form` + `zodResolver`, using insert schemas from
  `@shared/schema`.
- **UI.** `shadcn/ui` (Radix + Tailwind) in `client/src/components/ui/`;
  app-level shared components in `client/src/components/`. Visual rules are in
  `design_guidelines.md` at the repository root.
- **Offline.** Dexie (IndexedDB) under `client/src/lib/`, with draft autosave and
  the `OfflineBanner` component. Wider offline mode is behind
  `OFFLINE_MODE_ENABLED` and is not enabled in production.

| Path | Purpose |
|---|---|
| `client/src/app/` | Shells, access guards, page registries |
| `client/src/pages/` | Pages, grouped by module (`factory/`, `pos/`, `properties/`, `sp/`, `retail/`, …) |
| `client/src/components/` | Shared and feature components; `ui/` holds the shadcn primitives |
| `client/src/contexts/` | React contexts (company, currency, mode, …) |
| `client/src/hooks/` | Reusable hooks |
| `client/src/lib/` | API client, query client, offline and sync logic |

## Backend (`server/`)

**Startup.** `npm start` first runs `scripts/db/migrate.mjs deploy` as its own
process (see [Schema and migrations](#schema-and-migrations)), then starts
`dist/index.js` with two preloads: `server/startupPreload.mjs`, which runs the
read-only schema gate (`server/schema/startupSchemaGate.mjs`), and
`server/runtimeMemoryGuard.mjs`. `server/index.ts` composes the app; its
concerns live in focused modules:

| Module | Concern |
|---|---|
| `server/startup/sessionMiddleware.ts` | Session configuration with the PostgreSQL session store |
| `server/security/csrfProtection.ts` | CSRF token and enforcement, with the origin guard in `server/security/originGuard.ts` |
| `server/security/securityHeaders.ts` | Security headers |
| `server/startup/staticServing.ts` | Serving the built SPA in production |
| `server/vite.ts` | Vite middleware in development |
| `server/wsServer.ts` | WebSocket channel |
| `server/startup/postStartupJobs.ts` | Background jobs started after listen |

**Routes.** `server/routes.ts` registers the request boundaries (webhooks,
tenant isolation, voucher boundaries) and then
`server/routes/applicationRoutes.ts`, which owns registrar order and calls the
domain `register*Routes(app)` modules. Route modules are grouped by domain under
`server/routes/` (`vouchers/`, `containers/`, `factory/`, `admin/`, `payroll/`,
`rental/`, `stock/`, `stats/`, `sp/`, `pos/`, …).

**Auth middleware.** `server/auth.ts` exports `requireAuth`, `requireRole`
(Developer always passes), `canDelete`, `canModifyDate` and `checkPOSLocation`;
`requireNonPOS` is in `server/authWriteGuards.ts`. Page, action and export
permissions are checked by `requirePageAccess`, `requireActionAccess` and
`requireExportAccess` in `server/lib/permissionMiddleware.ts`, which also
exports `enforcePermissionKey` for the access boundary. The permission catalog
is `PERMISSION_CATALOG` in `shared/permissionConfig.ts`.

**Storage and services.** `server/storage.ts` exposes one `storage` object
composed from the domain modules in `server/storage/` (`accounting/`, `auth.ts`,
`containers-store/`, `employees.ts`, `factory/`, `inventory/`, `pos/`,
`stock-ops/`, `suppliers.ts`, …). Business logic that spans tables lives in
`server/services/<domain>/` (`accounting/`, `inventory/`, `factory/`,
`security/`, `scheduler/`, …).

**Inventory integrity.** Every stock mutation goes through `adjustInventory()`
in `server/inventoryHelper.ts`, which takes row-level locks and computes cost;
`reverseInventoryByExactValue()` in the same file undoes a movement at its
original value.

## Schema and migrations

`shared/schema.ts` re-exports `shared/schema/index.ts`. Always import from
`@shared/schema`, not from the individual files. The schema is split by domain:
`common.ts`, `accounting.ts`, `inventory.ts`, `containers.ts`, `pos.ts`,
`properties.ts`, `sp.ts`, `users.ts`, `retail*.ts`, `cost-centers.ts`,
`unifiedAccounting.ts`, and the `erp/`, `factory/` and `runtime/` directories.

The database schema itself is owned by the numbered SQL files in `migrations/`,
applied only by `scripts/db/migrate.mjs`:

- The server process never changes the schema. At startup it verifies it
  read-only and refuses to start if the database is behind, ahead, modified or
  never migrated.
- `npm start` runs `migrate.mjs deploy` before the server: it adopts a legacy
  database once, then applies pending migrations, each in its own transaction
  under an advisory lock. A failure exits non-zero, so the platform keeps the
  previous release serving. `SKIP_DEPLOY_MIGRATIONS=1` skips the step.
- `drizzle-kit push` is not used anywhere.

Full guide: [engineering/database-migrations.md](engineering/database-migrations.md).

## Accounting core

All financial records are double-entry vouchers: every voucher's debits equal
its credits, and account balances are derived from posted vouchers, never set
directly. ERP, Factory and Properties share the same accounting tables and
posting services in `server/services/accounting/`. See
[accounting/accounting-flow.md](accounting/accounting-flow.md) and
[accounting/vouchers-flow.md](accounting/vouchers-flow.md).

## Build

```bash
npm run dev     # tsx server/index.ts with Vite middleware on one port (5000)
npm run build   # vite build → dist/public, scripts/build-server.mjs (esbuild) → dist/index.js,
                # then verify the server bundle and runtime dependencies
npm start       # migrate.mjs deploy, then node dist/index.js with the preloads
```

`prebuild` asserts that `vite` and `esbuild` resolve and that the lockfile uses
the public registry. Everything the production bundle imports must be in
`dependencies`, because deployment runs `npm ci` with `NODE_ENV=production`;
`npm run verify:runtime-dependencies` (the last build step) enforces this.
