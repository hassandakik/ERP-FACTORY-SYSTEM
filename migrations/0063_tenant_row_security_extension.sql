-- Extend company-scope row security to the tenant tables that only had
-- application-layer filters (audit DATA-02 / SEC-10, plan item 3.12).
--
-- Policy shape: exactly the existing one, public.erp_company_scope_matches()
-- on USING and WITH CHECK. That function already implements the whole design:
--   - app.current_company_id: the active company (set per request/transaction
--     by server/db.ts from the AsyncLocalStorage scope, or by
--     assertTransactionCompanyScope);
--   - app.authorized_company_ids: verified secondary companies, used by the
--     intercompany, consolidated-report and scheduled-report paths
--     ("authorized-companies" scope);
--   - app.company_scope_maintenance = on: process-owned scheduler/system work
--     (runWithDatabaseMaintenanceScope);
--   - no scope at all raises 22023 (fails closed, never an all-company view).
--
-- ENABLE, deliberately not FORCE. The 72 tables protected so far are FORCE'd
-- because the application still connects as the table owner. Forcing these
-- 312 tables now would turn every unscoped code path that touches them (for
-- example the startup repair repairCompletedOrderBaleStatuses, which reads
-- factory_bales with no tenant scope) into a 22023 error at the next deploy.
-- With ENABLE the table owner (today's runtime role and the migration role) is
-- unaffected, and the policies bind as soon as the application connects with
-- the non-owner runtime role prepared by 0064_runtime_app_role.sql.
-- docs/engineering/database-runtime-role.md describes that switch.
--
-- Not covered here (listed with reasons in that document):
--   - tables whose company_id is nullable (NULL rows are shared/global rows
--     and would disappear under this policy: needs a per-table decision);
--   - factory_daily_bale_scans, factory_ground_scan_items (text company_id);
--   - factory_edge_* (LAN edge sync; the edge has its own restricted-role
--     rollout in deploy/lan/prepare-restricted-role.sql);
--   - identity / authorization tables read to compute the scope itself
--     (user_company_roles, user_locations, ...);
--   - child tables without company_id (each needs an EXISTS-on-parent policy).
--
-- Idempotent: a policy is created only when the table has no policy of that
-- name yet; ENABLE ROW LEVEL SECURITY is a no-op when already enabled.

DO $tenant_rls$
DECLARE
  plain_tables text[] := ARRAY[
    'account_display_layout', 'accounting_posting_requests', 'agent_accounts', 'ai_action_log',
    'ai_agent_approvals', 'ai_agent_tasks', 'ai_company_snapshots', 'ai_correction_memory',
    'ai_import_jobs', 'approval_requests', 'bale_label_prints', 'bale_products',
    'bale_recode_sessions', 'bale_sequences', 'bale_transfers', 'bales', 'business_alerts',
    'canonical_stock_movement_audit', 'canonical_stock_movement_requests',
    'canonical_stock_movements', 'chat_messages', 'code_patch_history', 'company_settings',
    'container_documents', 'container_freight', 'container_freight_payments', 'container_sales',
    'containers', 'customer_balances', 'customer_destination_price_lists',
    'customer_dispatch_bale_scans', 'customer_dispatch_batch_sequences',
    'customer_dispatch_batches', 'customer_dispatch_truck_rides', 'customer_invoice_sequences',
    'customer_logos', 'customer_order_expected_lines', 'customer_order_extra_expected_lines',
    'customer_order_priority_scan_configs', 'customer_orders', 'customer_price_lists',
    'customer_proformas', 'dashboard_account_selections', 'dashboard_cash_accounts',
    'dashboard_payable_accounts', 'employee_advance_repayments', 'employee_advances',
    'employee_attendance', 'employee_bale_pct_rates', 'employee_bale_rates', 'employee_bonuses',
    'employee_groups', 'employees', 'erp_payroll_runs', 'erp_supplier_return_allocation_rows',
    'erp_supplier_return_batches', 'erp_supplier_return_lines', 'erp_worker_docs', 'exchange_rates',
    'factory_account_whatsapp_rules', 'factory_advance_repayments', 'factory_alerts',
    'factory_attendance', 'factory_bale_cost_snapshots', 'factory_bale_import_batches',
    'factory_bale_order_status_repairs', 'factory_bale_photos', 'factory_bale_product_images',
    'factory_bale_production_attributions', 'factory_bale_products', 'factory_bale_recost_runs',
    'factory_bale_sequences', 'factory_bale_waste_dispatches', 'factory_bales',
    'factory_categories', 'factory_contacts', 'factory_container_ais_position_history',
    'factory_container_commissions', 'factory_container_other_charges',
    'factory_container_plan_allocations', 'factory_container_plan_bales',
    'factory_container_plan_container_events', 'factory_container_plan_containers',
    'factory_container_plan_documents', 'factory_container_plan_lines', 'factory_container_plans',
    'factory_container_profit_snapshots', 'factory_container_receipts',
    'factory_container_vessel_tracking', 'factory_containers',
    'factory_customer_loading_date_repair_audit',
    'factory_customer_returned_loading_date_repair_audit', 'factory_daily_kpi_snapshots',
    'factory_daily_usages', 'factory_daybook_entries', 'factory_destination_normalization_audit',
    'factory_duty_audit_log', 'factory_finalized_sale_returns', 'factory_fixed_production_plans',
    'factory_fx_agent_wallet_operations', 'factory_fx_agent_wallets', 'factory_fx_allocations',
    'factory_fx_rates', 'factory_invoice_document_snapshots', 'factory_invoice_loading_bales',
    'factory_invoice_loading_sessions', 'factory_legacy_bale_cost_repairs',
    'factory_loading_agents', 'factory_loading_dispatch_closure_history',
    'factory_loading_dispatch_events', 'factory_loading_dispatch_expected_articles',
    'factory_loading_dispatch_expected_bales', 'factory_loading_dispatch_scans',
    'factory_loading_dispatches', 'factory_mix_batches', 'factory_offload_additional_charges',
    'factory_payrolls', 'factory_physical_bale_deletions', 'factory_pos_sale_bales',
    'factory_pos_sale_items', 'factory_pos_sales', 'factory_pressing_assignments',
    'factory_pressing_batches', 'factory_pressing_confirmations', 'factory_pressing_corrections',
    'factory_pressing_downtime', 'factory_pressing_machines', 'factory_pressing_saved_views',
    'factory_pressing_sessions', 'factory_pressing_shifts', 'factory_priority_auto_allocations',
    'factory_priority_scan_history', 'factory_production_bonus_allocations',
    'factory_production_bonus_runs', 'factory_production_plans',
    'factory_production_position_memberships', 'factory_production_position_plan_entries',
    'factory_production_position_rules', 'factory_production_positions',
    'factory_production_sessions', 'factory_production_target_bonus_category_rates',
    'factory_production_target_bonus_rates', 'factory_production_target_bonus_weekly_methods',
    'factory_raw_material_adjustments', 'factory_raw_stock', 'factory_recalc_undo_log',
    'factory_replay_consumed_tokens', 'factory_scheduled_containers', 'factory_settings',
    'factory_sheets', 'factory_sheets_sacks', 'factory_sheets_sacks_log',
    'factory_shipping_availability', 'factory_shipping_container_documents',
    'factory_shipping_container_rows', 'factory_staff_tracking_entries',
    'factory_staff_tracking_period_closures', 'factory_status_builder_log',
    'factory_stock_value_events', 'factory_supplier_categories', 'factory_supplier_fx_transfers',
    'factory_supplier_payments', 'factory_supplier_score_snapshots', 'factory_suppliers',
    'factory_target_bonus_category_allocation_sets', 'factory_target_bonus_category_bale_snapshots',
    'factory_target_bonus_category_day_captures', 'factory_target_bonus_category_reviews',
    'factory_target_bonus_checkout_details', 'factory_target_bonus_manual_payments',
    'factory_target_bonus_payments', 'factory_target_bonus_rates', 'factory_target_bonus_reviews',
    'factory_target_bonus_unpaid_rate_revisions', 'factory_target_bonus_weekly_payments',
    'factory_target_bonus_weekly_reviews', 'factory_transporter_transactions',
    'factory_transporters', 'factory_v3_loads', 'factory_waste_entries', 'factory_worker_advances',
    'factory_worker_categories', 'factory_worker_deductions', 'factory_worker_documents',
    'factory_worker_production_link_members', 'factory_worker_production_link_target_defaults',
    'factory_worker_production_links', 'factory_worker_production_target_defaults',
    'factory_workers', 'file_folders', 'financial_operation_requests', 'fiscal_period_closures',
    'freight_accounts', 'git_agent_adjustments', 'git_agent_notes', 'git_prepaid_activity_log',
    'git_prepaid_designations', 'gl_inventory_cutovers', 'historical_sales_cost_repair_apply_log',
    'historical_sales_cost_repair_checks', 'historical_sales_cost_repair_rows', 'import_batches',
    'insurance_member_monthly_amounts', 'insurance_members', 'inventory_negative_layers',
    'inventory_valuation_overrides', 'inventory_value_movements', 'live_spreadsheets',
    'location_price_groups', 'location_whatsapp_stock_deliveries',
    'location_whatsapp_stock_reports', 'location_whatsapp_stock_schedules', 'locations',
    'mix_batches', 'notification_rules', 'offline_negative_stock_flags',
    'operational_voucher_requests', 'party_account_whatsapp_rules', 'pending_barcodes',
    'pos_offline_queue', 'pos_shifts', 'pos_transfer_approval_settings', 'production_bales',
    'production_raw_stock', 'proforma_stock_reservations', 'properties_account_wa_deliveries',
    'properties_account_wa_schedules', 'properties_cutover_po_history',
    'properties_cutover_voucher_history', 'property_monthly_ledger', 'property_payments',
    'property_units', 'purchase_orders', 'recurring_journals', 'reference_sequences',
    'retail_accounting_settings', 'retail_barcode_sequences', 'retail_brands',
    'retail_cash_movements', 'retail_cash_reason_accounts', 'retail_discount_approvals',
    'retail_inventory_openings', 'retail_label_print_events', 'retail_pos_payments',
    'retail_pos_return_items', 'retail_pos_returns', 'retail_pos_sale_items', 'retail_pos_sales',
    'retail_pos_settings', 'retail_product_variants', 'retail_products', 'retail_promotions',
    'retail_stock_count_events', 'retail_stock_count_lines', 'retail_stock_count_sessions',
    'retail_stock_movements', 'retail_stock_operations', 'retail_variant_inventory',
    'salary_advances', 'snapshot_pinned_accounts', 'sp_audit_events', 'sp_completion_records',
    'sp_container_git_tracking', 'sp_container_lines', 'sp_containers', 'sp_idempotency_keys',
    'sp_offload_charges', 'sp_offload_reversals', 'sp_offloads', 'sp_prepaid_charges',
    'sp_production_evidence', 'sp_profit_manual_corrections', 'sp_profit_splits', 'sp_sale_lines',
    'sp_sales', 'sp_stock_movements', 'spreadsheets', 'status_builder_sheets', 'status_report_runs',
    'status_report_templates', 'stock_categories', 'stock_grades', 'stock_group_location_archives',
    'stock_item_code_aliases', 'stock_item_merge_logs', 'stock_transfer_export_wa_groups',
    'stored_files', 'supplier_tracking_defaults', 'suppliers', 'support_ticket_attachment_blobs',
    'support_ticket_attachments', 'support_ticket_comments', 'support_ticket_events',
    'support_ticket_notification_contacts', 'support_ticket_notifications', 'support_ticket_outbox',
    'support_ticket_participants', 'support_ticket_records', 'support_tickets',
    'transporter_entry_due_dates', 'transporter_payment_allocations',
    'transporter_payment_settings', 'voucher_number_sequences', 'voucher_path_request_guards',
    'waste_dispatches', 'whatsapp_message_schedules', 'worker_bonuses'
  ];
  table_name text;
  policy_name text;
  policy_expression text;
  shaped record;
BEGIN
  -- Owned by company_id alone. Long table names would push the usual
  -- "<table>_company_scope_policy" past PostgreSQL's 63-byte identifier limit;
  -- policy names are per table, so those use the plain name.
  FOREACH table_name IN ARRAY plain_tables LOOP
    policy_expression := 'public.erp_company_scope_matches(company_id)';
    policy_name := CASE WHEN length(table_name) <= 42 THEN table_name || '_company_scope_policy'
                        ELSE 'company_scope_policy' END;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    IF NOT EXISTS (SELECT 1 FROM pg_policies p
                    WHERE p.schemaname = 'public' AND p.tablename = table_name AND p.policyname = policy_name) THEN
      EXECUTE format('CREATE POLICY %I ON public.%I USING (%s) WITH CHECK (%s)',
                     policy_name, table_name, policy_expression, policy_expression);
    END IF;
  END LOOP;

  -- Rows a second company legitimately reads and maintains (a parent
  -- company's proforma shipped to a subsidiary, a rental contract linked to a
  -- tenant company, an auto-transfer into a destination company), and the two
  -- bigint company_id tables.
  FOR shaped IN
    SELECT * FROM (VALUES
      ('supplier_proformas',
       '(public.erp_company_scope_matches(company_id) OR public.erp_company_scope_matches(destination_company_id))'),
      ('property_contracts',
       '(public.erp_company_scope_matches(company_id) OR public.erp_company_scope_matches(linked_company_id))'),
      ('rental_auto_transfer_configs',
       '(public.erp_company_scope_matches(company_id) OR public.erp_company_scope_matches(dest_company_id))'),
      ('phase3_inventory_valuation_baselines', 'public.erp_company_scope_matches(company_id::integer)'),
      ('phase3_inventory_valuation_cutovers', 'public.erp_company_scope_matches(company_id::integer)')
    ) AS v(table_name, expression)
  LOOP
    policy_name := shaped.table_name || '_company_scope_policy';
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', shaped.table_name);
    IF NOT EXISTS (SELECT 1 FROM pg_policies p
                    WHERE p.schemaname = 'public' AND p.tablename = shaped.table_name
                      AND p.policyname = policy_name) THEN
      EXECUTE format('CREATE POLICY %I ON public.%I USING (%s) WITH CHECK (%s)',
                     policy_name, shaped.table_name, shaped.expression, shaped.expression);
    END IF;
  END LOOP;
END
$tenant_rls$;
