-- Disposable records with the shape the 0117 correction was approved for.
-- Written without triggers, like history that was posted long ago.
SET session_replication_role = replica;
INSERT INTO companies(id, code, name) VALUES (12, 'EUR12', 'Euro rates'), (13, 'EUR13', 'Other company');
INSERT INTO factory_suppliers(id, company_id, name, current_raw_material_cost_per_kg_usd)
  VALUES (41, 12, 'Supplier A', 0.5), (46, 12, 'Supplier B', 0.6);
INSERT INTO factory_containers(id, company_id, container_number, supplier_id, status, currency_code, freight_currency_code,
    commission_currency_code, commission_amount, rate_per_kg, total_kg, actual_received_kg, freight,
    fx_rate_to_usd, fx_rate_to_usd_import, fx_rate_to_usd_offload, rate_per_kg_usd, final_payable_amount, final_payable_amount_usd)
  VALUES
    (124, 12, 'FFAU4505143', 41, 'OFFLOADED', 'EUR', 'EUR', 'EUR', 0, 0.36, 21080, 20980, 0, 1.18, 1.18, 1, 0.516435, 10834.80, 10834.80),
    (133, 12, 'TRHU4484730', 41, 'OFFLOADED', 'EUR', 'EUR', 'EUR', 0, 0.36, 21510, 21400, 0, 1.18, 1.18, 1, 0.521030, 11150.05, 11150.05),
    (137, 12, 'CMAU9360487', 46, 'OFFLOADED', 'EUR', 'EUR', 'USD', 500, 0.35, 20680, 20680, 3380, 1, 1, 1, 0.604968, 12510.74, 12510.74),
    (166, 12, 'CMAU8679130', 41, 'OFFLOADED', 'EUR', 'EUR', 'EUR', 0, 0.36, 21040, 20900, 0, 1, 1, 1, 0.514911, 10761.63, 10761.63),
    (167, 12, 'BMOU5660312', 41, 'OFFLOADED', 'EUR', 'EUR', 'EUR', 0, 0.36, 20960, 20770, 0, 1, 1, 1, 0.516747, 10732.83, 10732.83);
INSERT INTO factory_raw_stock(id, company_id, container_id, received_kg, used_kg, cost_per_kg, cost_per_kg_usd, offloaded_at)
  VALUES (128, 12, 124, 20980, 20980, 0.516435, 0.539798, '2026-06-25 12:00'),
         (141, 12, 133, 21400, 0, 0.521030, 0.539798, '2026-07-07 05:00'),
         (243, 12, 137, 20680, 20680, 0.604968, 0.604968, '2026-08-17 20:00'),
         (244, 12, 166, 20900, 0, 0.514911, 0.514911, '2026-08-18 13:09'),
         (245, 12, 167, 20770, 0, 0.516747, 0.516747, '2026-08-18 13:10');
INSERT INTO factory_offload_additional_charges(company_id, container_id, description, amount, currency_code, fx_rate_to_usd)
  VALUES (12, 124, 'Clearance', 3246, 'USD', 1), (12, 133, 'Clearance', 3406.45, 'USD', 1), (12, 137, 'Clearance', 1392.74, 'USD', 1),
         (12, 166, 'Clearance', 3187.23, 'USD', 1), (12, 167, 'Clearance', 3187.23, 'USD', 1);
INSERT INTO factory_container_receipts(id, company_id, container_id, receipt_date, received_kg, cumulative_received_kg, currency_code,
    fx_rate_to_usd, fixed_cost_per_kg, fixed_cost_per_kg_usd, receipt_value, receipt_value_usd)
  VALUES (71, 12, 137, '2026-08-17', 20680, 20680, 'EUR', 1, 0.537621, 0.537621, 11118.00228, 11118.00228);
-- One batch takes all of container 124, before the next one arrives; another takes all of 137.
INSERT INTO factory_mix_batches(id, company_id, batch_number, batch_code, batch_date, total_weight_kg, cost_per_kg, total_cost, status)
  VALUES (1, 12, 'B1', 'B1', '2026-06-26', 20980, 0.5, 10490, 'COMPLETED'), (2, 12, 'B2', 'B2', '2026-08-18', 41360, 0.55, 22748, 'COMPLETED');
INSERT INTO factory_mix_batch_sources(id, mix_batch_id, source_type, container_id, inventory_supplier_id, weight_kg, quantity_kg, cost_per_kg, total_cost, created_at)
  VALUES (1, 1, 'SUPPLIER_FIFO', 124, 41, 20980, 20980, 0.5, 10490, '2026-06-26 13:00'),
         (2, 2, 'SUPPLIER_FIFO', 137, 46, 20680, 20680, 0.6, 12408, '2026-08-18 14:00'),
         (3, 2, 'SUPPLIER_FIFO', NULL, NULL, 20680, 20680, 0.5, 10340, '2026-08-18 14:00');
INSERT INTO ledger_accounts(id, company_id, code, name, account_type)
  VALUES (814, 12, 'GOODS', 'Goods import', 'Expense'), (805, 12, 'FREIGHT', 'Freight', 'Expense'), (900, 13, 'OTHER', 'Other', 'Expense');
INSERT INTO vouchers(id, company_id, voucher_number, voucher_type, voucher_date, currency, total_amount, optional)
  VALUES (8962, 12, 'FACTORY-IMPORT-124-1', 'Journal', '2026-06-10', 'EUR', 7588.80, false),
         (9378, 12, 'FACTORY-IMPORT-133-1', 'Journal', '2026-06-18', 'EUR', 7743.60, false),
         (9594, 12, 'FACTORY-IMPORT-137-1', 'Journal', '2026-06-23', 'EUR', 7238.00, false),
         (10567, 12, 'FACTORY-IMPORT-166-1', 'Journal', '2026-07-13', 'EUR', 7574.40, false),
         (10705, 12, 'FACTORY-IMPORT-167-1', 'Journal', '2026-07-16', 'EUR', 7545.60, false),
         (12431, 12, 'FACTORY-FREIGHT-137-1', 'Journal', '2026-08-17', 'USD', 3988.40, false),
         (20000, 12, 'FACTORY-IMPORT-200-1', 'Journal', '2026-07-16', 'EUR', 1000.00, false);
INSERT INTO voucher_entries(voucher_id, company_id, ledger_account_id, factory_supplier_id, debit_amount, credit_amount,
    transaction_currency, transaction_debit_amount, transaction_credit_amount, base_debit_amount, base_credit_amount,
    historical_exchange_rate, rate_convention)
  SELECT v.id, 12, CASE WHEN side = 'D' THEN 814 END, CASE WHEN side = 'C' THEN CASE v.id WHEN 9594 THEN 46 ELSE 41 END END,
         CASE WHEN side = 'D' THEN round(v.total_amount * 1.18, 2) ELSE 0 END, CASE WHEN side = 'C' THEN round(v.total_amount * 1.18, 2) ELSE 0 END,
         'EUR', CASE WHEN side = 'D' THEN v.total_amount ELSE 0 END, CASE WHEN side = 'C' THEN v.total_amount ELSE 0 END,
         CASE WHEN side = 'D' THEN v.total_amount * 1.18 ELSE 0 END, CASE WHEN side = 'C' THEN v.total_amount * 1.18 ELSE 0 END,
         1.18, 'BASE_PER_TRANSACTION'
    FROM vouchers v CROSS JOIN (VALUES ('D'), ('C')) AS s(side) WHERE v.currency = 'EUR';
INSERT INTO voucher_entries(voucher_id, company_id, ledger_account_id, factory_supplier_id, debit_amount, credit_amount,
    transaction_currency, transaction_debit_amount, transaction_credit_amount, base_debit_amount, base_credit_amount,
    historical_exchange_rate, rate_convention)
  VALUES (12431, 12, 805, NULL, 3988.40, 0, 'USD', 3988.40, 0, 3988.40, 0, 1, 'IDENTITY'),
         (12431, 12, NULL, 46, 0, 3988.40, 'USD', 0, 3988.40, 0, 3988.40, 1, 'IDENTITY');
INSERT INTO factory_daybook_entries(company_id, tx_date, tx_type, description, reference_id, currency_code, amount_currency, amount_usd, fx_rate_to_usd)
  VALUES (12, '2026-06-10', 'CONTAINER_IMPORT', 'FFAU4505143', 124, 'EUR', 7588.80, 7588.80, 1),
         (12, '2026-08-17', 'OFFLOAD_RAW_STOCK', 'Offloaded: 20680.000 kg at 0.537621/kg (inclusive)', 243, 'EUR', 11118, 11118, 1);
SET session_replication_role = origin;
