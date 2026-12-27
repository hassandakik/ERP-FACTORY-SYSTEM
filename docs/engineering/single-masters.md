# Single masters: one definition per table, one master per business party

Audit item 4.4 (`artifacts/engineering/system-audit-20261209/audit-unification.md`, U-04 and U-07).
Status on this branch: **step 1 done** (one Drizzle definition per table), **suppliers migrated**
(migration 0072), **workers and products migrated** (migrations 0113 and 0114), **containers designed,
not migrated**.

## 1. One Drizzle definition per table (done)

18 table names were declared by two or three different `pgTable` objects. The narrower ones lacked
columns the database has, so a writer that imported them could not set those columns.

| Table | Was declared in | Now declared only in |
|---|---|---|
| `factory_bales`, `customer_order_lines`, `customer_order_bales`, `customer_order_bales_history`, `customer_order_expected_lines`, `customer_proforma_lines`, `customer_dispatch_bale_scans`, `customer_order_bale_removals`, `factory_pos_sale_items`, `factory_v3_load_bales`, `factory_invoice_loading_bales`, `bale_recode_items` | `shared/schema/factory/*.ts` (without the `_ar` column) and `factoryBilingualTables*.ts` / `factoryBaleRecodeItems.ts` | `shared/schema/factory/*.ts` (full definition) |
| `factory_bale_products`, `factory_categories` | `factory/suppliers-containers-helpers.ts`, `factoryBilingualTablesHelpers.ts`, `factoryTrilingualCatalogTables.ts` (16 / 18 / 20 columns) | `factory/suppliers-containers-helpers.ts` (all `_ar`/`_fr` columns and the normalized article-code index) |
| `canonical_stock_movements`, `..._requests`, `..._audit` | `shared/schema/runtime/inventory.ts` and `server/services/inventory/canonicalStockMovementTables.ts` | `shared/schema/runtime/inventory.ts` (the server module re-exports it) |
| `suppliers` | `erp/parties.ts` (no `company_id`) and `supplierCompanyScope.ts` | `supplierCompanyScope.ts`; `suppliers` in `erp/parties.ts` is the same object |

Behaviour change: `@shared/schema`'s `factoryBaleProducts` and `factoryCategories` now also select
`name_fr` / `description_fr` (the columns exist in every database), and `suppliers` selects
`company_id`. `insertSupplierSchema` keeps its client form shape (the server supplies the company).

Guard: `tests/schema-one-definition-per-table.test.ts` loads every module under `shared/schema` (and the
server re-export) and fails when a table name maps to more than one table object. The count can only
stay at zero.

## 2. The forked masters

| Concept | ERP fork | Factory fork | Who uses which | Overlap |
|---|---|---|---|---|
| Supplier | `suppliers` (14 Drizzle columns, `code` + `legal_name`, `ledger_account_id`) | `factory_suppliers` (`name`, broker flag, parent, category, locked raw-material cost) | A company is either ERP or Factory (`AuthenticatedApp` picks the shell), so each company uses one fork. `voucher_entries` carries `supplier_id` **and** `factory_supplier_id`. | Clean: identity, contact, opening balance, active state |
| Worker | `employees` (payroll, bonuses, balances) | `factory_workers` (50 HR columns: documents, rates, shifts) | Same split by company kind. `voucher_entries.employee_id` only; Factory payroll posts to ledger accounts. | Name, code, phone, department, active |
| Product | `stock_items` (+ `bale_products`) | `factory_bale_products` (trilingual names, label colour, prices) | ERP stock is quantity/value per location; Factory stock is per bale. Mapping tables already exist: `stock_item_code_aliases`, `factory_edge_stock_item_map`. | Code, name, prices; units differ (item vs bale) |
| Container | `containers` (51 columns, ERP PO/freight) | `factory_containers` (89 columns, FX per charge, pre-offload charges) | ERP containers post through `postFactoryVoucherTx` too. Tracking provider chain is partly shared. | Number, supplier, dates, tracking fields; costing differs |

### Chosen shape: a master table with one row per fork row

For each concept, one `<concept>_masters` table holds the fields both forks share, plus exactly one
link back to its fork row (`erp_<x>_id` or `factory_<x>_id`, unique, `ON DELETE CASCADE`, with a check
that exactly one is set). Module-only fields stay on the fork. Triggers on both forks upsert the
master on every insert/update, so the hundreds of existing writer sites keep both in sync without
change. Readers move onto the master one at a time. When every reader and writer uses the master,
the forks' shared columns can be dropped and the link inverted (fork row references master), which is
the "retire the fork" step.

Why not a view: a view over `UNION ALL` of the forks has no stable id of its own, cannot carry a
cross-company identity later, and cannot be the target of a foreign key. Why not one physical table
now: the forks have module-specific columns (50 HR fields, 89 container cost fields) and hundreds of
write sites; a master table lets readers move first with no write-path risk.

Cross-company identity (the same real supplier serving an ERP and a Factory company) is a later,
reviewed step: add a nullable `party_id` on the master that groups masters of different companies.
It needs an owner decision on matching rules (name, tax id, phone) and is deliberately not automatic.

## 3. Suppliers (implemented: migration 0072)

`supplier_masters` (`shared/schema/supplierMasters.ts`):

| Master column | From `suppliers` (`source_kind = 'erp'`) | From `factory_suppliers` (`source_kind = 'factory'`) |
|---|---|---|
| `company_id` | `company_id` | `company_id` |
| `erp_supplier_id` / `factory_supplier_id` | `id` / NULL | NULL / `id` |
| `code` | `code` | NULL (Factory suppliers have no code) |
| `display_name` | `legal_name` | `name` |
| `phone`, `email`, `address` | same | same |
| `opening_balance` (numeric 20,4) | `COALESCE(opening_balance, 0)` | `opening_balance` |
| `is_active` | `active` | `is_active` |
| `deleted_at` | `deleted_at` | NULL (Factory has no soft delete) |
| `created_at` | `created_at` | `created_at` |

Stays on the fork: ERP `tax_id`, `payment_terms`, `ledger_account_id`, `stock_group_id`, the
`opening_balance_*` currency columns; Factory `contact_person`, `notes`, `parent_id`,
`supplier_category_id`, `is_broker`, `linked_supplier_id`, `current_raw_material_cost_per_kg_usd`.

- **Backfill**: the migration upserts a master for every existing fork row (idempotent).
- **Sync**: `AFTER INSERT OR UPDATE` triggers `supplier_masters_sync` on both forks; the cascade
  removes the master with its fork row (company deletion included).
- **Row security**: `ENABLE` + `supplier_masters_company_scope_policy`, as migration 0068.
- **Readers moved**: voucher-entry supplier names and codes in
  `server/storage/accounting/voucherRecords.ts` (`getVoucherEntriesByVoucher`),
  `server/services/global-transaction/globalTransactionDetailQueries.ts` (`loadVoucherDetailEntries`) and
  `server/routes/global-transaction/loadGlobalVoucherViewEntries.ts`, through `server/services/parties/supplierMasterJoins.ts`.
- **Proof**: `tests/supplier-masters.database.test.ts` (real Postgres): every fork row has one
  master with equal fields after inserts, updates, soft deletes and a re-run backfill; deletes cascade;
  the moved readers return the same names and codes as the old per-fork joins.

Reconciliation query (run on any database; must return no rows):

```sql
SELECT 'erp' AS fork, s.id FROM suppliers s LEFT JOIN supplier_masters m ON m.erp_supplier_id = s.id
 WHERE m.id IS NULL OR m.display_name <> s.legal_name OR m.code IS DISTINCT FROM s.code
UNION ALL
SELECT 'factory', f.id FROM factory_suppliers f LEFT JOIN supplier_masters m ON m.factory_supplier_id = f.id
 WHERE m.id IS NULL OR m.display_name <> f.name;
```

Next steps for suppliers: move the supplier pickers and lists (`/api/suppliers`, `/api/factory/suppliers`)
to read identity from the master; then add `voucher_entries.supplier_master_id` (backfilled from the two
fork columns) so balances can be grouped by one id; then retire the duplicated identity columns.

## 4. Workers and products (implemented: migrations 0113 and 0114)

Same shape as suppliers: one master row per fork row, exactly one link (unique, checked, `ON DELETE` and
`ON UPDATE CASCADE`), written only by triggers. The application only reads the masters.

`worker_masters` (`shared/schema/workerMasters.ts`):

| Master column | From `employees` (`source_kind = 'erp'`) | From `factory_workers` (`source_kind = 'factory'`) |
|---|---|---|
| `erp_employee_id` / `factory_worker_id` | `id` / NULL | NULL / `id` |
| `code` | `code` | `employee_code` |
| `display_name` | `first_name \|\| ' ' \|\| last_name`, untrimmed | `full_name` |
| `phone`, `department` | same | `phone1`, `department` |
| `is_active` | `active` | `active` |
| `joined_on` | `join_date` | `date_joined` |
| `deleted_at` | `deleted_at` | NULL (Factory has no soft delete) |

`product_masters` (`shared/schema/productMasters.ts`):

| Master column | From `stock_items` (`source_kind = 'erp'`) | From `factory_bale_products` (`source_kind = 'factory'`) |
|---|---|---|
| `stock_item_id` / `factory_bale_product_id` | `id` / NULL | NULL / `id` |
| `unit_kind` | `item` (counted in the row's own `uom`) | `bale` |
| `code`, `name` | same | same |
| `article_code`, `name_ar`, `name_fr` | NULL (Factory only) | same |
| `selling_price` (numeric 20,2, NULL kept) | same | same |
| `is_active`, `deleted_at` | `active`, `deleted_at` | `active`, `deleted_at` |

Both also carry `company_id`, `created_at` (the fork's) and `updated_at` (last change of a shared column).
Payroll, advances, balances and pay rates stay on the worker forks (`erp_payroll_runs` and
`factory_payrolls` are separate engines). Quantities, costs, weights, groups, categories and labels stay
on the product forks. `employees.employee_type` (`Employee` or `Worker`) also stays: a list
of one kind still needs the fork.

### The triggers

`<master>_sync_insert` and `<master>_sync_update` on each fork. They run inside every write of four busy
tables, so they are built not to fail and to cost little:

- The functions are `SECURITY DEFINER` and closed to `PUBLIC`. A role that may write the fork but has no
  grant on the master (`erp_edge_runtime` between a migration and the re-run of
  `deploy/lan/prepare-restricted-role.sql`) can still write. Row security on the master does not bind
  them; the fork's own policy has already accepted the row.
- Text columns have no length limit. An empty name becomes `''`, an empty `active` or `created_at` its
  default, and a row without a company is skipped. The forks forbid these today; an offline PC relaxes
  `NOT NULL` on withheld columns.
- The update trigger has a `WHEN` clause over the shared columns, so a balance, salary, cost or weight
  update never calls the function.
- The PC sync applies cloud rows with `session_replication_role = replica`, which skips triggers; the
  masters arrive as synced tables of their own (they have `company_id`).

Cost of updating 5,000 rows in one statement (PostgreSQL 16, local, 20,000 to 50,000 rows per table,
median of three):

| Statement | Without triggers | With triggers |
|---|---|---|
| `employees`: rename | 50 ms | 173 ms |
| `employees`: balance only | 47 ms | 52 ms |
| `factory_workers`: rename | 61 ms | 178 ms |
| `factory_workers`: hourly rate only | 62 ms | 63 ms |
| `stock_items`: selling price | 132 ms | 231 ms |
| `stock_items`: reorder level only | 123 ms | 100 ms |
| `factory_bale_products`: selling price | 848 ms | 993 ms |
| `factory_bale_products`: production price only | 814 ms | 957 ms |

Inserting 5,000 `stock_items` rows took 75 ms without and 226 ms with the triggers. The cost is about
0.03 ms for each row that is new or whose shared columns change, and nothing measurable otherwise (the
last row of the table is noise: its trigger does not fire).

### Migration locks

Each migration is its own transaction. From `CREATE TABLE` to commit it blocks writes, not reads, on its
two forks and on `companies`: 0.5 s for 40,000 people and 0.8 s for 70,000 products in the same test. `lock_timeout`
is 10 s; a busy table fails the deploy step, which rolls back and can be run again. The backfill needs the
maintenance scope because `stock_items` forces row security on its owner.

### Readers moved

- `server/routes/payroll/worker-stats-advances/deductionsRoutes.ts`: the worker name of
  `/api/factory/worker-deductions` (was a join to `factory_workers`) and `/api/payroll/worker-deductions`
  (was a join to `employees`), through `server/services/parties/workerMasterJoins.ts`.
  A deduction names an ERP employee (`employee_id`) or a Factory worker (`worker_id`), never both
  (migration 0116), so each reader joins its own link column.

These read both forks and were left:

- `server/services/factory-attendance/deviceManagement.ts` (`loadDeviceMappings`) returns the employee's
  first and last name as two fields, which one display name cannot reproduce. It can move when the
  response carries one name.
- `machineAttendanceReportData.ts` and `laborFacts.ts` read pay fields from the same fork row, so the
  join would stay.
- No query joins both product forks to show a name or code. The ones that touch both
  (`stockValuation.ts`, `factoryValuation.ts`, `inventoryReadinessPlan.ts`,
  `legacyMissingBaleRecovery.ts`) match a stock item to a bale product by code: stock logic.

### `bale_products` is not included

It is still written, so it cannot be mapped read-only: `POST`, `PATCH` and `DELETE /api/bale-products`
(`registerBaleProductCatalogRoutes.ts` through `server/storage/factory/products.ts`) and the Excel
import in `baleProductRoutes.ts`. The routes are registered in the running application, although no
screen in `client/src` calls the writes today. Decide first whether the list is retired or becomes a third fork of
`product_masters`; the second needs a third link column and a wider `product_masters_one_fork` check.

The alias tables (`stock_item_code_aliases`, `factory_edge_stock_item_map`) are unchanged. Pointing them
at master ids is a later step.

### Proof and reconciliation

`tests/worker-product-masters.database.test.ts` runs the two queries below (it reads them from this file)
after inserts, updates, soft deletes, deletes, bulk updates and a re-run of each migration, and as
restricted roles. `tests/worker-master-readers.database.test.ts` compares the moved readers with the old
joins. Both queries must return no rows on any database:

```sql
SELECT 'erp' AS fork, f.id FROM employees f LEFT JOIN worker_masters m ON m.erp_employee_id = f.id
 WHERE m.id IS NULL
    OR (m.company_id, m.source_kind, m.code, m.display_name, m.phone, m.department, m.is_active, m.joined_on, m.deleted_at)
       IS DISTINCT FROM
       (f.company_id, 'erp', f.code, f.first_name || ' ' || f.last_name, f.phone, f.department, f.active, f.join_date, f.deleted_at)
UNION ALL
SELECT 'factory', f.id FROM factory_workers f LEFT JOIN worker_masters m ON m.factory_worker_id = f.id
 WHERE m.id IS NULL
    OR (m.company_id, m.source_kind, m.code, m.display_name, m.phone, m.department, m.is_active, m.joined_on, m.deleted_at)
       IS DISTINCT FROM
       (f.company_id, 'factory', f.employee_code, f.full_name, f.phone1, f.department, f.active, f.date_joined, NULL::timestamp);
```

```sql
SELECT 'erp' AS fork, f.id FROM stock_items f LEFT JOIN product_masters m ON m.stock_item_id = f.id
 WHERE m.id IS NULL
    OR (m.company_id, m.source_kind, m.unit_kind, m.code, m.name, m.selling_price, m.is_active, m.deleted_at)
       IS DISTINCT FROM
       (f.company_id, 'erp', 'item', f.code, f.name, f.selling_price, f.active, f.deleted_at)
UNION ALL
SELECT 'factory', f.id FROM factory_bale_products f LEFT JOIN product_masters m ON m.factory_bale_product_id = f.id
 WHERE m.id IS NULL
    OR (m.company_id, m.source_kind, m.unit_kind, m.code, m.article_code, m.name, m.name_ar, m.name_fr, m.selling_price, m.is_active, m.deleted_at)
       IS DISTINCT FROM
       (f.company_id, 'factory', 'bale', f.code, f.article_code, f.name, f.name_ar, f.name_fr, f.selling_price, f.active, f.deleted_at);
```

Run them as the owner with the maintenance scope on
(`SET app.company_scope_maintenance = 'on'`), or they see one company or refuse to run. If one returns
rows, run the two backfill `INSERT` statements at the end of the migration again.

### Restoring data into an existing schema

A full restore (`pg_restore` of schema and data) needs nothing special: triggers are created after the
rows are loaded. A **data-only** restore into a migrated database is different. The triggers create the
masters while the forks load, and the masters' own rows then fail as duplicates. Do one of these:

- leave the masters out of the dump, and let the triggers create them (with new master ids, which
  nothing refers to today):

  ```bash
  pg_dump --data-only --exclude-table-data=public.supplier_masters \
    --exclude-table-data=public.worker_masters --exclude-table-data=public.product_masters ...
  ```

- or restore everything with `pg_restore --data-only --disable-triggers` (needs a superuser), which
  loads the masters exactly as they were dumped.

Run the reconciliation queries afterwards in both cases.

### Undoing

A release that has applied a migration cannot be replaced by an older one, and the startup check compares
the whole schema. To undo, ship a forward migration in the release that points `deductionsRoutes.ts` back
at the forks, and remove the two `pgTable` definitions:

```sql
SET LOCAL lock_timeout = '10s';
DROP TRIGGER IF EXISTS worker_masters_sync_insert ON public.employees;
DROP TRIGGER IF EXISTS worker_masters_sync_update ON public.employees;
DROP TRIGGER IF EXISTS worker_masters_sync_insert ON public.factory_workers;
DROP TRIGGER IF EXISTS worker_masters_sync_update ON public.factory_workers;
DROP TRIGGER IF EXISTS product_masters_sync_insert ON public.stock_items;
DROP TRIGGER IF EXISTS product_masters_sync_update ON public.stock_items;
DROP TRIGGER IF EXISTS product_masters_sync_insert ON public.factory_bale_products;
DROP TRIGGER IF EXISTS product_masters_sync_update ON public.factory_bale_products;
DROP FUNCTION IF EXISTS public.worker_masters_sync_erp();
DROP FUNCTION IF EXISTS public.worker_masters_sync_factory();
DROP FUNCTION IF EXISTS public.product_masters_sync_erp();
DROP FUNCTION IF EXISTS public.product_masters_sync_factory();
DROP TABLE IF EXISTS public.worker_masters;
DROP TABLE IF EXISTS public.product_masters;
```

No business data is lost: every master value is a copy of a fork value.

In an emergency, stop the triggers at once with `ALTER TABLE public.<fork> DISABLE TRIGGER <name>` for
the eight triggers above. The masters then go stale (the deductions lists show old names, or
`Worker #<id>` for new ERP staff). The next start refuses until the triggers are enabled again or
`SCHEMA_STARTUP_VERIFY=history` is set. After enabling them, run the backfill statements again.

## 5. Containers (designed, not migrated)

**`container_masters`**: `company_id`, `source_kind`, `erp_container_id` → `containers.id`,
`factory_container_id` → `factory_containers.id`; `container_number`, `supplier_master_id` (via the
supplier master, which exists), `status`, `eta`
(`eta` / `arrival_date`), `total_kg`, `rate_per_kg`, the shared tracking fields, `deleted_at`.
Costing (FX per charge, pre-offload charges, commission) stays on the fork. Highest risk: 61 + 58
write sites and the tracking provider chain; do it last.

Learned from workers and products:

- Use the trigger form of 0113 and 0114, not 0072: `SECURITY DEFINER`, unlimited text, and a `WHEN` clause.
  Containers are updated often by tracking and costing, and most of those updates change no shared column.
- `supplier_master_id` is a lookup, not a copy. A container trigger that finds no supplier master must
  store NULL, not fail. Reading it through the fork's supplier id at query time avoids the lookup.
- `factory_containers.tracking_last_checked_at` and `tracking_next_check_at` change on every poll. Leave
  them off the master, or every poll writes two rows.
- Neither container fork forces row security today; the backfill needs the maintenance scope if one ever does.

Order: suppliers (done) → workers (done) → products (done) → containers.
