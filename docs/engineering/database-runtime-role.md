# Runtime database role and tenant row security

Audit items SEC-10 and DATA-02 (plan item 3.12). Migrations
[`0068_tenant_row_security_extension.sql`](../../migrations/0068_tenant_row_security_extension.sql)
and [`0069_runtime_app_role.sql`](../../migrations/0069_runtime_app_role.sql).

## What the migrations change

- **0068** enables company-scope row security on 312 more tenant tables, with the
  policy every protected table already uses: `erp_company_scope_matches(company_id)`
  on `USING` and `WITH CHECK`. Three tables that a second company legitimately reads
  also match on that company (`supplier_proformas.destination_company_id`,
  `property_contracts.linked_company_id`, `rental_auto_transfer_configs.dest_company_id`).
  The function already implements the whole scope model:
  - `app.current_company_id` is the active company. `server/db.ts` sets it on every
    leased connection from the request's AsyncLocalStorage scope
    (`server/security/access/companyScopeStage.ts`); services can pin it on a
    transaction with `assertTransactionCompanyScope`.
  - `app.authorized_company_ids` holds verified secondary companies
    ("authorized-companies" scope: intercompany flows, consolidated reports,
    scheduled reports, parent-company postings).
    The active company is named there too, so a transaction pinned to the other company still sees its own rows.
    A route opts in through `crossCompany` in the access manifest: `authorized-companies` for the user's own companies,
    `company-family` for the active company's parent and direct subsidiaries.
  - `app.company_scope_maintenance = on` is process-owned system work
    (`runWithDatabaseMaintenanceScope`: scheduler ticks, workers, provisioning).
  - With no scope at all, any access raises SQLSTATE 22023
    (`app.current_company_id is required for tenant data access`).
- The new policies are **ENABLE'd, not FORCE'd**. The 72 tables protected before are
  FORCE'd because the application connects as the table owner; forcing 312 more
  would make every code path that touches them without a scope fail at the next
  deploy. With ENABLE, the owner (today's application connection and the migration
  runner) is unaffected; the policies bind any role that does not own the tables.
- **0112** adds five tables that 0068 had deferred, with the same ENABLE'd policy:
  `bale_product_categories`, `pressing_batches`, `sp_permission_grants`,
  `factory_daily_bale_scans` and `factory_ground_scan_items`. The last two have a
  text `company_id`, so their policy compares the scope as text.
- **0113** and **0114** create `worker_masters` and `product_masters` with the same ENABLE'd policy. The
  sync triggers that write them run as the table owner ([single-masters.md](single-masters.md)).
- **0115** makes `erp_current_company_id()` return NULL instead of raising when the maintenance scope is on
  and no company is set. PostgreSQL runs every scope lookup when it rechecks a row that another session
  has just changed, so maintenance work failed there. Without the maintenance scope a missing company
  still raises, and no policy allows a row by comparing it with NULL.
- **0119** covers 51 tables without a `company_id`, again ENABLE'd only. Each scope lookup runs once per query.
  - 41 child tables: a row is visible, and may be written, when its owning parent row is visible. The parent is
    read under its own policy, so a child also follows companies the parent is shared with. The migration refuses a
    parent without row security. A child whose parent row is gone (seven of these tables have no foreign key to it)
    is visible to the owner and to maintenance only.
  - Intercompany tables that name two companies: either company reads and writes the row. Writes cannot ask for both
    companies, as 0053 does: posting a voucher pins the transaction to that voucher's company
    (`assertTransactionCompanyScope`), and the services write the trade, payment, batch or invoice row after that. The
    policy stops a third company; it does not stop one side of a pair from naming a wrong partner on its own row.
  - `intercompany_import_batches` and `intercompany_shared_charge_invoices` name the selling company, and the buying
    companies share them through their own trades. `intercompany_import_batch_containers` is the same the other way
    round. `intercompany_permission_grants` belongs to the company that granted.
  - Eleven of the join columns had no index; the migration adds them. As `erp_app`, a report over many lines pays one
    primary-key lookup per line (about 0.5 s instead of 0.1 s for 200,000 of 800,000 sales lines on a test machine).
- **0120** creates `uploaded_images` (worker and bale photos, product images, customer logos) with the same ENABLE'd policy as 0068.
- **0121** creates `import_undo_snapshots` (undo of the container tracking imports) with the same policy.
- **0133** creates the three tables of the AI connector without row security: none belongs to a company, and the
  connector checks company access itself on every request.
- **0122** lets a company read the rows of another company that its own records name: the container it bought through an
  active linked trade (it may also save tracking on it), the supplier on its order, proforma or container, the shop in
  its bonus rates, and the unit, months and payments of a lease shared with it. The policies only add to those of 0068.
  They cannot limit which columns a buyer saves on a linked container; the tracking pages do.
- **0069** creates `erp_app`: `NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
  NOREPLICATION NOBYPASSRLS`, with `SELECT, INSERT, UPDATE, DELETE` on every table,
  `USAGE, SELECT, UPDATE` on every sequence, the same as default privileges for
  objects later migrations create, and read-only access to `schema_migrations`. It
  owns nothing and cannot run DDL. If the migration user lacks `CREATEROLE`, the
  migration skips the role with a NOTICE instead of failing the deploy.
- `scripts/db/migrate.mjs` connects with `MIGRATION_DATABASE_URL` when it is set,
  else `DATABASE_URL` (unchanged behaviour). `npm start` runs `migrate.mjs deploy`
  first, so the release step migrates as the owner while the server uses
  `DATABASE_URL`.
- The startup schema gate logs the runtime role posture on every start
  (`"action":"runtime-role"`, `restricted: true|false`). With
  `DATABASE_REQUIRE_RESTRICTED_ROLE=1` an unrestricted role (superuser, BYPASSRLS
  or owning tables) refuses to start.

Until the setting below is on, the startup log shows a WARN that the runtime role is not restricted.

## Switching a server to the restricted login

One setting does it. `DATABASE_URL` stays the owner's connection string.

1. Set `DATABASE_RESTRICTED_LOGIN=1` on the service and restart it.
   - The release step (`migrate.mjs deploy`) runs as the owner. After the migrations it creates or refreshes the login
     `erp_app_login`, a member of `erp_app` ([`restrictedLogin.mjs`](../../server/schema/restrictedLogin.mjs)).
   - The server then replaces its own `DATABASE_URL` with that login before it opens a connection, and refuses to
     start unless the role is restricted (`DATABASE_REQUIRE_RESTRICTED_ROLE`).
   - The password is derived from the owner's password. It is stored nowhere, an old and a new instance agree on it
     during a deploy, and it changes when the owner's password changes.
2. The startup log must show `Database runtime role is restricted; company-scope row security applies` with
   `"role":"erp_app_login","restricted":true`.
3. **Way back**, at any point: remove the setting (or set it to `0`) and restart. The ENABLE'd policies do not bind the
   owner; no schema change is needed.

If any step fails, `npm start` stops and the platform keeps the previous instance running.

Try it on a copy of real data first: this is where code paths without a company scope show up. Use login and company
switching, every module, POS, intercompany trades and payments, consolidated and scheduled reports, WhatsApp workers
and exports. Search the logs for `app.current_company_id is required` (22023), `row-level security` (42501) and
`permission denied`. Each hit is a code path that touches a covered table without a scope: wrap it in the request's
tenant scope, an "authorized-companies" scope, or `runWithDatabaseMaintenanceScope` for system work. Also check that
multi-company screens still list every company they should: a read that filters `company_id IN (...)` under an
"active-company" scope returns only the active company.

The owner needs `CREATEROLE` (Render's does). Where it lacks it, 0069 logs `erp_app role not created` and an
administrator creates both roles and sets `DATABASE_URL` (login) and `MIGRATION_DATABASE_URL` (owner) by hand instead
of using the setting:

```sql
CREATE ROLE erp_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE erp_app_login LOGIN PASSWORD '<generated>' IN ROLE erp_app
  NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION INHERIT;
-- as the owner (erp_user):
GRANT CONNECT ON DATABASE erp_db_qscj_64lv_e7rz_8744_2lm3 TO erp_app;
GRANT USAGE ON SCHEMA public TO erp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO erp_app;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO erp_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO erp_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO erp_app;
REVOKE INSERT, UPDATE, DELETE ON public.schema_migrations FROM erp_app;
```

Other clients: backups (`pg_dump`), restore and adoption tooling, and the
`db:*` scripts must keep using the owner URL. The LAN edge has its own restricted
role preparation (`deploy/lan/prepare-restricted-role.sql`, `erp_edge_runtime`).
If a later migration is ever run by a different owner role, the default privileges
from 0069 do not apply to its objects: re-run the grants above.

## Speed: which indexes row security allows

Under row security PostgreSQL uses an index only for conditions that cannot leak a value: plain comparisons of a
column do, but conditions that call `UPPER`, `BTRIM`, `LIKE`, `ILIKE` or a timestamp-to-date cast do not. The same
query is then a fast index lookup as the owner and a read of the whole company as `erp_app_login`. One such lookup
per query costs little; one per row does not: after the switch, saving a new factory product took up to 14 seconds,
because the Arabic name fill looked the article code up again for each of 20,000 rows.

- Never put a condition like that in a subquery that runs once per row. Read the list once and compare with `IN`, as
  `onlyForNamedProductCandidates` ([`productSnapshotCandidates.ts`](../../server/services/bilingual-snapshot/productSnapshotCandidates.ts)) does.
- Time heavy queries as `erp_app_login`, not as the owner.

## Not covered (deferred, with the reason)

- **Nullable `company_id`** (NULL marks a shared/global row that this policy would
  hide; each needs a `company_id IS NULL OR ...` read rule and a write rule decided
  per table): audit_log, erp_user_page_access, login_history, notifications,
  user_activity_log, user_presence. Checked again for 0112 and still not safe:
  - agent_declarant_mappings: the group agent and duty report reads every assigned
    company in one request, under the scope of the active company only;
  - container_document_types: the factory document routes read all types without
    a company filter to decide whether a container's documents are complete;
  - whatsapp_recipients, whatsapp_stock_settings, scheduled_whatsapp_occurrences:
    senders look recipients up by id alone, and the stock report settings are one
    row (id 1) for the whole system.
- **Identity and authorization tables** that are read to compute the scope itself
  (before a company is resolved, or across all of a user's companies); they need a
  user-based policy, not a company one: user_company_roles, user_locations,
  user_location_cash_accounts, user_security_permissions, user_feature_overrides,
  role_feature_permissions, factory_user_page_access, factory_user_profiles,
  notification_push_preferences.
- **LAN edge sync** (own restricted-role rollout): factory_edge_applied_events,
  factory_edge_applied_receipts, factory_edge_applied_vouchers,
  factory_edge_apply_approvals, factory_edge_attachment_outbox,
  factory_edge_event_applied_receipts, factory_edge_event_conflicts,
  factory_edge_payment_outbox, factory_edge_pc_record_map, factory_edge_pc_row_digests,
  factory_edge_pos_outbox, factory_edge_pressing_outbox, factory_edge_receiving_outbox,
  factory_edge_staged_events, factory_edge_staged_vouchers, factory_edge_stock_outbox,
  factory_edge_voucher_outbox.
- **LAN edge child tables**: factory_edge_event_conflict_decisions, factory_edge_stock_item_map (with the LAN tables
  above).
- **Child tables below a table that is itself not covered**: notification_push_deliveries (notifications) and
  scheduled_whatsapp_attachments (scheduled_whatsapp_occurrences). A policy cannot follow a parent without one.
- **import_logs**: `container_id` may be empty, and a file's fingerprint is unique across all companies, so the
  duplicate check has to see every company's imports.
- **Intercompany tables** checked for 0119 and still not safe:
  - intercompany_audit_events: services and database guards look up evidence by key from either side, some events name
    only the source company, and a guard that cannot see its evidence stops protecting;
  - properties_purchasing_enrollments: the Properties guards check every enrollment, whichever company is active;
  - intercompany_account_links and intercompany_payment_requests: the link list and the request inbox show all of a
    user's companies while only the active one is in scope;
  - intercompany_pos_configs: a rebuild counts the other source companies of a shared voucher before it deletes it;
  - sp_migration_cutovers and sp_migration_rehearsal_runs: read before a request has a scope, to decide whether it may
    write at all;
  - sp_migration_container_charges: Developer migration tools work on two companies chosen in the request.
- **Not reviewed yet**: tables outside the lists above that also reach a company only through another table, for
  example bale_transfer_items, ai_import_rows, container_tracking_checks, container_tracking_events,
  customer_order_bales_history, factory_daybook_entry_edits, factory_production_plan_entries,
  intercompany_link_recipients, intercompany_payment_allocations, intercompany_reconciliation_findings,
  intercompany_shared_charge_allocations and intercompany_trade_line_links.
- **AI connector**: the live connector pins the caller's company before its first read. `retailSaleBindings.ts` and
  `retailStockCountBindings.ts` read without a scope, so `erp_app` refuses them. The live connector does not offer them;
  give them the caller's tenant scope before it does.
- **No tenant link** (global tables, sessions, users, settings, migration
  bookkeeping, edge cursors and counters): left as they are.

## Tests

- `tests/tenant-rls-runtime-role.test.ts`: as `erp_app` on the migrated database,
  company A sees only its rows, cannot insert or move rows into company B on every
  one of the covered tables, fails closed without a scope, and the
  authorized-companies, maintenance and counterpart-company paths still see both
  companies; the role cannot run DDL or write the migration history.
- `tests/maintenance-scope-row-recheck.database.test.ts`: two sessions on the same row, in and outside the
  maintenance scope (0115), and one scope lookup per query.
- `tests/company-scope-runtime-role-routes.database.test.ts`: the pages of the 0112
  tables, over HTTP, while the database session runs as `erp_app`.
- `tests/tenant-rls-child-and-intercompany.database.test.ts`: every table of 0119 as `erp_app`. A company cannot
  read, insert, change or move another company's row, both sides of a trade share its rows, and a third company does
  not.
- `tests/child-tables-runtime-role-routes.database.test.ts`: pages of the 0119 tables, over HTTP, as `erp_app`, and a
  shared freight invoice confirmed by the seller and read by one of its buying companies.
- `tests/cross-company-runtime-role-routes.database.test.ts`: the pages and transfers that span companies, and a start-up
  repair, as `erp_app`; a company outside the family stays hidden.
- `tests/runtime-role-posture.test.ts`: the startup posture check.
- `tests/db/migration-runner.node.test.mjs`: fresh install equals the manifest,
  `verify` passes, `deploy` migrates through `MIGRATION_DATABASE_URL`, and the restricted login it prepares can
  neither change the schema nor become the owner.
- `tests/restricted-database-login.test.ts`: the derived connection string and the setting.
