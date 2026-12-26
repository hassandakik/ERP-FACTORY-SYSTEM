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
- **0069** creates `erp_app`: `NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
  NOREPLICATION NOBYPASSRLS`, with `SELECT, INSERT, UPDATE, DELETE` on every table,
  `USAGE, SELECT, UPDATE` on every sequence, the same as default privileges for
  objects later migrations create, and read-only access to `schema_migrations`. It
  owns nothing and cannot run DDL. If the migration user lacks `CREATEROLE`, the
  migration skips the role with a NOTICE instead of failing the deploy (see step 2).
- `scripts/db/migrate.mjs` connects with `MIGRATION_DATABASE_URL` when it is set,
  else `DATABASE_URL` (unchanged behaviour). `npm start` runs `migrate.mjs deploy`
  first, so the release step migrates as the owner while the server uses
  `DATABASE_URL`.
- The startup schema gate logs the runtime role posture on every start
  (`"action":"runtime-role"`, `restricted: true|false`). With
  `DATABASE_REQUIRE_RESTRICTED_ROLE=1` an unrestricted role (superuser, BYPASSRLS
  or owning tables) refuses to start.

Nothing changes in production until the steps below are done: after deploying this
release the startup log shows a WARN that the runtime role is not restricted.

## Production switch (owner applies; nothing in render.yaml was changed)

1. **Deploy the release** as usual. The release step applies 0068 and 0069 as the
   current owner (`erp_user`). Check the deploy log for
   `erp_app role not created: ... lacks CREATEROLE`.
2. **If erp_app was not created**, a database administrator runs, as a role with
   `CREATEROLE`, then re-runs 0069's grants as the owner:
   ```sql
   CREATE ROLE erp_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
   -- as the owner (erp_user):
   GRANT CONNECT ON DATABASE erp_db_qscj_64lv_e7rz_8744_2lm3 TO erp_app;
   GRANT USAGE ON SCHEMA public TO erp_app;
   GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO erp_app;
   GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO erp_app;
   ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO erp_app;
   ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO erp_app;
   REVOKE INSERT, UPDATE, DELETE ON public.schema_migrations FROM erp_app;
   ```
3. **Create the login user** (password generated into the secret manager, never in
   source control or chat):
   ```sql
   CREATE ROLE erp_app_login LOGIN PASSWORD '<generated>' IN ROLE erp_app
     NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION INHERIT;
   ```
4. **Rehearse on staging first** (required: this is where unscoped code paths show
   up). Restore a recent production backup to a staging database, run the release
   there with `MIGRATION_DATABASE_URL` = owner URL, `DATABASE_URL` = `erp_app_login`
   URL and schedulers enabled. Exercise login and company switching, every module,
   POS, intercompany trades and payments, consolidated and scheduled reports,
   WhatsApp workers, exports and the startup repairs. Search the logs for
   `app.current_company_id is required` (22023), `row-level security` (42501) and
   `permission denied`. Each hit is a code path that reads or writes a newly covered
   table without a scope: wrap it in the request's tenant scope, an
   "authorized-companies" scope, or `runWithDatabaseMaintenanceScope` for system
   work. Also check that multi-company screens (Developer views, group reports)
   still list every company they should: a read that filters `company_id IN (...)`
   under an "active-company" scope now returns only the active company.
5. **Switch production.** In the Render service environment:
   - add `MIGRATION_DATABASE_URL` with the current owner connection string (the value
     `DATABASE_URL` has today; in render.yaml that is
     `fromDatabase: { name: database, property: connectionString }`);
   - change `DATABASE_URL` to the `erp_app_login` connection string (same host,
     port, database and SSL settings; a secret, `sync: false` in render.yaml).
   Restart. The startup log must show
   `"Database runtime role is restricted; company-scope row security applies"`
   with `"role":"erp_app_login","restricted":true`.
6. **After a quiet soak**, set `DATABASE_REQUIRE_RESTRICTED_ROLE=1` so that an
   accidental return to the owner URL refuses to start.
7. **Rollback** at any point: set `DATABASE_URL` back to the owner connection string
   and restart. The ENABLE'd policies become inert again for the owner; no schema
   change is needed.

Other clients: backups (`pg_dump`), restore and adoption tooling, and the
`db:*` scripts must keep using the owner URL. The LAN edge has its own restricted
role preparation (`deploy/lan/prepare-restricted-role.sql`, `erp_edge_runtime`).
If a later migration is ever run by a different owner role, the default privileges
from 0069 do not apply to its objects: re-run the grants in step 2.

## Not covered by 0068 (deferred, with the reason)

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
- **Child tables without `company_id`** that reach a tenant parent by foreign key;
  each needs an `EXISTS` policy on its owning parent (and an index check on the
  join), chosen per table because several have more than one tenant parent:
  bale_recode_items, container_charges, container_offload_items, container_offloads,
  credit_note_items, customer_order_bale_removals, customer_order_bales,
  customer_order_charges, customer_order_lines, customer_proforma_lines,
  draft_pos_sale_items, draft_pos_sales, employee_group_members, erp_payroll_run_items,
  factory_edge_event_conflict_decisions, factory_edge_stock_item_map,
  factory_mix_batch_sources, factory_target_bonus_category_allocations,
  factory_v3_load_bales, import_logs, inter_company_transfers, mix_batch_sources,
  notification_push_deliveries, po_line_items, salary_advance_deductions, sales_items,
  scheduled_whatsapp_attachments, sp_migration_container_charges,
  stock_adjustment_items, stock_adjustment_vouchers, stock_group_location_archive_items,
  stock_item_location_prices, stock_transfer_items, stock_transfer_revision_items,
  stock_transfer_vouchers, supplier_container_loaded_items, supplier_containers,
  supplier_proforma_lines, waste_dispatch_items, whatsapp_message_schedule_deliveries,
  whatsapp_message_schedule_recipients.
- **Intercompany tables** keyed by source/destination company columns rather than
  `company_id`; they need the two-company policy shape of 0053 per table:
  intercompany_audit_events, intercompany_container_payments,
  intercompany_destination_receipt_items, intercompany_destination_receipts,
  intercompany_import_batch_containers, intercompany_import_batches,
  intercompany_permission_grants, intercompany_relationship_policies,
  intercompany_repair_requests, intercompany_shared_charge_invoices,
  intercompany_shared_charge_po_allocations, intercompany_trade_cancellations,
  intercompany_trade_revisions, intercompany_trade_source_pos, intercompany_trades,
  intercompany_account_links, intercompany_pos_configs, intercompany_payment_requests,
  properties_purchasing_enrollments, properties_supplier_aliases, sp_migration_cutovers,
  sp_migration_rehearsal_runs.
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
- `tests/runtime-role-posture.test.ts`: the startup posture check.
- `tests/db/migration-runner.node.test.mjs`: fresh install equals the manifest,
  `verify` passes, and `deploy` migrates through `MIGRATION_DATABASE_URL`.
