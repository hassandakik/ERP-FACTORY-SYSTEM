-- Company-scope row security for child tables and intercompany tables.
--
-- 0068 covered the tables that carry a company_id and deferred two groups,
-- listed in docs/engineering/database-runtime-role.md:
--
-- 1. Child tables without company_id. Their policy is "the parent row is
--    visible": an EXISTS on the owning parent by its primary key. The lookup
--    runs under the parent's own policy, so a child row follows its parent
--    exactly, including the companies a parent is shared with (a proforma's
--    destination company, both sides of a linked trade). A parent without row
--    security would make the rule meaningless, so this migration refuses one.
-- 2. Intercompany tables, which name two companies instead of one. Either
--    company reads and writes the row; a company named by neither side does
--    not. Writes cannot ask for both, as 0053 does: posting a voucher pins the
--    transaction to that voucher's company, and the services write the trade,
--    payment or transfer row after posting on one side.
--
-- Maintenance is checked first and each scope lookup runs once per query, the
-- form of 0097. ENABLE, not FORCE: the table owner (today's application
-- connection) is unaffected; the policies bind the restricted role of 0069.
--
-- Tables of these groups that stay out, because a policy would hide rows a
-- code path or a database guard needs, are listed with their reason in the
-- document above.
--
-- No row is read or rewritten. Each statement needs a brief table lock;
-- lock_timeout makes a busy table fail this migration (rolled back as a whole)
-- instead of queueing requests.
SET LOCAL lock_timeout = '10s';

-- Join columns that had no index: reading one parent's rows scanned the table,
-- and under a policy every scanned row costs a parent lookup.
CREATE INDEX IF NOT EXISTS bale_recode_items_session_idx ON public.bale_recode_items (session_id);
CREATE INDEX IF NOT EXISTS draft_pos_sales_location_idx ON public.draft_pos_sales (location_id);
CREATE INDEX IF NOT EXISTS employee_group_members_group_idx ON public.employee_group_members (employee_group_id);
CREATE INDEX IF NOT EXISTS erp_payroll_run_items_run_idx ON public.erp_payroll_run_items (run_id);
CREATE INDEX IF NOT EXISTS factory_mix_batch_sources_batch_idx ON public.factory_mix_batch_sources (mix_batch_id);
CREATE INDEX IF NOT EXISTS stock_adjustment_items_adjustment_idx ON public.stock_adjustment_items (adjustment_id);
CREATE INDEX IF NOT EXISTS stock_adjustment_vouchers_voucher_idx ON public.stock_adjustment_vouchers (voucher_id);
CREATE INDEX IF NOT EXISTS stock_group_location_archive_items_archive_idx
  ON public.stock_group_location_archive_items (archive_id);
CREATE INDEX IF NOT EXISTS stock_transfer_vouchers_voucher_idx ON public.stock_transfer_vouchers (voucher_id);
CREATE INDEX IF NOT EXISTS supplier_containers_supplier_idx ON public.supplier_containers (supplier_id);
CREATE INDEX IF NOT EXISTS waste_dispatch_items_dispatch_idx ON public.waste_dispatch_items (dispatch_id);

DO $migration$
DECLARE
  maintenance constant text := '(SELECT erp_company_scope_maintenance_enabled())';
  in_scope constant text :=
    '(%1$I = (SELECT erp_current_company_id()) OR %1$I = ANY ((SELECT erp_authorized_company_ids())::integer[]))';
  target record;
  row_visible text;
BEGIN
  -- Intercompany tables that name both companies. One company twice: the row
  -- belongs to that company only.
  FOR target IN
    SELECT * FROM (VALUES
      ('inter_company_transfers', 'from_company_id', 'to_company_id'),
      ('intercompany_relationship_policies', 'source_company_id', 'destination_company_id'),
      ('intercompany_trades', 'source_company_id', 'destination_company_id'),
      ('intercompany_trade_cancellations', 'source_company_id', 'destination_company_id'),
      ('intercompany_container_payments', 'source_company_id', 'destination_company_id'),
      ('properties_supplier_aliases', 'source_company_id', 'properties_company_id'),
      ('intercompany_permission_grants', 'granting_company_id', 'granting_company_id')
    ) AS v(table_name, first_company, second_company)
  LOOP
    row_visible := maintenance || ' OR ' || format(in_scope, target.first_company);
    IF target.second_company <> target.first_company THEN
      row_visible := row_visible || ' OR ' || format(in_scope, target.second_company);
    END IF;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', target.table_name);
    EXECUTE format('CREATE POLICY %I ON public.%I USING (%s) WITH CHECK (%s)',
                   target.table_name || '_company_scope_policy', target.table_name, row_visible, row_visible);
  END LOOP;

  -- An import batch and a shared invoice name only the selling company; the
  -- buying companies reach them through their own containers and trades. A row
  -- of a batch names its buying company; the seller reaches it by the trade.
  FOR target IN
    SELECT * FROM (VALUES
      ('intercompany_import_batch_containers', 'destination_company_id',
       'SELECT 1 FROM public.intercompany_trades trade'
       || ' WHERE trade.id = intercompany_import_batch_containers.trade_id'),
      ('intercompany_import_batches', 'source_company_id',
       'SELECT 1 FROM public.intercompany_import_batch_containers item'
       || ' WHERE item.batch_id = intercompany_import_batches.id'),
      ('intercompany_shared_charge_invoices', 'source_company_id',
       'SELECT 1 FROM public.intercompany_shared_charge_allocations item'
       || ' JOIN public.intercompany_trades trade ON trade.id = item.trade_id'
       || ' WHERE item.invoice_id = intercompany_shared_charge_invoices.id')
    ) AS v(table_name, own_company, shared_through)
  LOOP
    row_visible := format('%s OR %s OR EXISTS (%s)', maintenance, format(in_scope, target.own_company),
                          target.shared_through);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', target.table_name);
    EXECUTE format('CREATE POLICY %I ON public.%I USING (%s) WITH CHECK (%s)',
                   target.table_name || '_company_scope_policy', target.table_name, row_visible, row_visible);
  END LOOP;

  -- Child rows follow their owning parent. A child that is itself a parent
  -- comes first.
  FOR target IN
    SELECT * FROM (VALUES
      ('bale_recode_items', 'session_id', 'bale_recode_sessions'),
      ('container_charges', 'container_id', 'containers'),
      ('container_offloads', 'container_id', 'containers'),
      ('container_offload_items', 'offload_id', 'container_offloads'),
      ('credit_note_items', 'voucher_id', 'vouchers'),
      ('customer_order_bale_removals', 'order_id', 'customer_orders'),
      ('customer_order_bales', 'order_id', 'customer_orders'),
      ('customer_order_charges', 'order_id', 'customer_orders'),
      ('customer_order_lines', 'order_id', 'customer_orders'),
      ('customer_proforma_lines', 'proforma_id', 'customer_proformas'),
      ('draft_pos_sales', 'location_id', 'locations'),
      ('draft_pos_sale_items', 'draft_id', 'draft_pos_sales'),
      ('employee_group_members', 'employee_group_id', 'employee_groups'),
      ('erp_payroll_run_items', 'run_id', 'erp_payroll_runs'),
      ('factory_mix_batch_sources', 'mix_batch_id', 'factory_mix_batches'),
      ('factory_target_bonus_category_allocations', 'allocation_set_id',
       'factory_target_bonus_category_allocation_sets'),
      ('factory_v3_load_bales', 'load_id', 'factory_v3_loads'),
      ('mix_batch_sources', 'mix_batch_id', 'mix_batches'),
      ('po_line_items', 'po_id', 'purchase_orders'),
      ('salary_advance_deductions', 'salary_advance_id', 'salary_advances'),
      ('sales_items', 'voucher_id', 'vouchers'),
      ('stock_adjustment_vouchers', 'voucher_id', 'vouchers'),
      ('stock_adjustment_items', 'adjustment_id', 'stock_adjustment_vouchers'),
      ('stock_group_location_archive_items', 'archive_id', 'stock_group_location_archives'),
      ('stock_item_location_prices', 'stock_item_id', 'stock_items'),
      ('stock_transfer_vouchers', 'voucher_id', 'vouchers'),
      ('stock_transfer_items', 'transfer_id', 'stock_transfer_vouchers'),
      ('stock_transfer_revisions', 'transfer_id', 'stock_transfer_vouchers'),
      ('stock_transfer_revision_items', 'revision_id', 'stock_transfer_revisions'),
      ('supplier_container_loaded_items', 'container_id', 'containers'),
      ('supplier_containers', 'supplier_id', 'suppliers'),
      ('supplier_proforma_lines', 'proforma_id', 'supplier_proformas'),
      ('waste_dispatch_items', 'dispatch_id', 'waste_dispatches'),
      ('whatsapp_message_schedule_deliveries', 'schedule_id', 'whatsapp_message_schedules'),
      ('whatsapp_message_schedule_recipients', 'schedule_id', 'whatsapp_message_schedules'),
      ('intercompany_trade_revisions', 'trade_id', 'intercompany_trades'),
      ('intercompany_trade_source_pos', 'trade_id', 'intercompany_trades'),
      ('intercompany_shared_charge_po_allocations', 'trade_id', 'intercompany_trades'),
      ('intercompany_destination_receipts', 'trade_id', 'intercompany_trades'),
      ('intercompany_destination_receipt_items', 'receipt_id', 'intercompany_destination_receipts'),
      ('intercompany_repair_requests', 'relationship_id', 'intercompany_relationship_policies')
    ) AS v(table_name, parent_column, parent_table)
  LOOP
    IF NOT (SELECT relrowsecurity FROM pg_catalog.pg_class
             WHERE oid = format('public.%I', target.parent_table)::regclass) THEN
      RAISE EXCEPTION 'parent % of % has no row security', target.parent_table, target.table_name;
    END IF;
    row_visible := format('%s OR EXISTS (SELECT 1 FROM public.%I parent WHERE parent.id = %I.%I)',
                          maintenance, target.parent_table, target.table_name, target.parent_column);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', target.table_name);
    EXECUTE format('CREATE POLICY %I ON public.%I USING (%s) WITH CHECK (%s)',
                   target.table_name || '_company_scope_policy', target.table_name, row_visible, row_visible);
  END LOOP;
END
$migration$;
