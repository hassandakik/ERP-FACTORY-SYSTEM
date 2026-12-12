-- Validate the 24 constraints the baseline added NOT VALID (audit DATA-01).
--
-- New rows have always been checked; this scans the historical rows once.
-- VALIDATE CONSTRAINT takes SHARE UPDATE EXCLUSIVE (reads and writes continue).
--
-- 1. Deterministic cleanup, only where the result is the same as the
--    constraint would have produced had it been valid all along:
--    - role, location and cash-account assignment rows of users that no
--      longer exist (their user FKs are ON DELETE CASCADE);
--    - cash-account assignment rows of companies that no longer exist
--      (configuration rows: nothing can use them without the company);
--    - import_logs.container_id pointing at a deleted container (optional
--      reference on a log row): set to NULL, the log row is kept.
--    Financial and stock rows (voucher entries, inventory, transfers, offloads,
--    mix batch sources, purchase orders) are never changed here.
-- 2. Each constraint is validated on its own. One whose historical rows still
--    violate it stays NOT VALID (still enforced for new rows) and is reported
--    with a WARNING naming it, so it can be repaired after review and
--    validated by a later migration. `npm run db:verify` counts what remains.

DELETE FROM public.user_company_roles r
 WHERE NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = r.user_id);

DELETE FROM public.user_locations l
 WHERE NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = l.user_id);

DELETE FROM public.user_location_cash_accounts a
 WHERE NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = a.user_id)
    OR NOT EXISTS (SELECT 1 FROM public.companies c WHERE c.id = a.company_id);

UPDATE public.import_logs g
   SET container_id = NULL
 WHERE g.container_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM public.containers c WHERE c.id = g.container_id);

DO $validate$
DECLARE
  target record;
BEGIN
  FOR target IN
    SELECT con.conrelid::regclass AS tbl, con.conname
      FROM pg_constraint con
     WHERE con.connamespace = 'public'::regnamespace
       AND NOT con.convalidated
       AND (con.conrelid::regclass::text, con.conname) IN (
         ('chat_messages', 'chat_messages_company_id_fkey'),
         ('container_offloads', 'container_offloads_location_id_fkey'),
         ('factory_mix_batch_sources', 'factory_mix_batch_sources_inventory_supplier_fk'),
         ('factory_raw_material_adjustments', 'factory_raw_material_adjustments_valuation_basis_chk'),
         ('import_logs', 'import_logs_container_id_fkey'),
         ('inventory', 'inventory_location_id_fkey'),
         ('purchase_orders', 'purchase_orders_zmw_historical_rate_ck'),
         ('stock_transfer_items', 'stock_transfer_items_source_location_id_fkey'),
         ('stock_transfer_items', 'stock_transfer_items_transfer_id_fkey'),
         ('stock_transfer_order_approval_deliveries', 'sto_wa_delivery_status_ck'),
         ('stock_transfer_order_approval_deliveries', 'sto_wa_manual_retry_count_ck'),
         ('stock_transfer_order_approval_events', 'sto_wa_event_type_ck'),
         ('stock_transfer_vouchers', 'sto_transfer_origin_ck'),
         ('user_company_roles', 'user_company_roles_user_fk'),
         ('user_location_cash_accounts', 'user_location_cash_accounts_company_fk'),
         ('user_location_cash_accounts', 'user_location_cash_accounts_user_fk'),
         ('user_locations', 'user_locations_user_fk'),
         ('voucher_entries', 'voucher_entries_amounts_non_negative'),
         ('voucher_entries', 'voucher_entries_bank_account_id_fkey'),
         ('voucher_entries', 'voucher_entries_employee_id_fkey'),
         ('voucher_entries', 'voucher_entries_factory_supplier_id_fkey'),
         ('voucher_entries', 'voucher_entries_fixed_asset_id_fkey'),
         ('voucher_entries', 'voucher_entries_ledger_account_id_fkey'),
         ('voucher_entries', 'voucher_entries_single_side')
       )
     ORDER BY 1, 2
  LOOP
    BEGIN
      EXECUTE format('ALTER TABLE %s VALIDATE CONSTRAINT %I', target.tbl, target.conname);
    EXCEPTION WHEN foreign_key_violation OR check_violation THEN
      RAISE WARNING 'constraint %.% left NOT VALID: historical rows violate it (%)',
        target.tbl, target.conname, SQLERRM;
    END;
  END LOOP;
END
$validate$;
