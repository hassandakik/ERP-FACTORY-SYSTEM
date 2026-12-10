# Single masters: one definition per table, one master per business party

Audit item 4.4 (`artifacts/engineering/system-audit-20261209/audit-unification.md`, U-04 and U-07).
Status on this branch: **step 1 done** (one Drizzle definition per table), **suppliers migrated**
(migration 0072), **workers, products and containers designed, not migrated**.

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
  `server/routes/global-transaction/globalTransactionDetailQueries.ts` (`loadVoucherDetailEntries`) and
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

## 4. Workers, products, containers (designed, not migrated)

Same pattern; each needs its own migration, triggers, backfill and reader moves.

**`worker_masters`**: `company_id`, `source_kind`, `erp_employee_id` → `employees.id`,
`factory_worker_id` → `factory_workers.id`; `code` (`employees.code` / `factory_workers.employee_code`),
`display_name` (`first_name || ' ' || last_name` / `full_name`), `phone` (`phone` / `phone1`),
`department`, `is_active` (`active` / `active`), `deleted_at` (`deleted_at` / NULL),
`joined_on` (`join_date` / `date_joined`). Payroll, advances and pay rates stay on the forks
(`erp_payroll_runs` vs `factory_payrolls` are separate engines and out of scope for a master).

**`product_masters`**: `company_id`, `source_kind`, `stock_item_id` → `stock_items.id`,
`factory_bale_product_id` → `factory_bale_products.id`; `code`, `article_code` (Factory only),
`name`, `name_ar`, `name_fr` (Factory only today), `selling_price`, `is_active`, `deleted_at`.
Units differ (ERP items have a `uom`; Factory products are bales with `weight_per_bale_kg`), so the
master carries `unit_kind` (`item` / `bale`). `bale_products` (ERP bales) is a third fork: decide first
whether it is still written (owner question); if not, map it read-only. The existing alias tables
(`stock_item_code_aliases`, `factory_edge_stock_item_map`) become rows pointing at master ids.

**`container_masters`**: `company_id`, `source_kind`, `erp_container_id` → `containers.id`,
`factory_container_id` → `factory_containers.id`; `container_number`, `supplier_master_id` (via the
supplier master: needs suppliers done first, which it now is), `status`, `eta`
(`eta` / `arrival_date`), `total_kg`, `rate_per_kg`, the shared tracking fields, `deleted_at`.
Costing (FX per charge, pre-offload charges, commission) stays on the fork. Highest risk: 61 + 58
write sites and the tracking provider chain; do it last.

Order: suppliers (done) → containers' supplier link → workers → products → containers.
