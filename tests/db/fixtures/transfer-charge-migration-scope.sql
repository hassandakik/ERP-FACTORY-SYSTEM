SET session_replication_role=replica;
INSERT INTO companies(id,code,name) VALUES (1,'TEST1','Tenant One'),(2,'TEST2','Tenant Two') ON CONFLICT DO NOTHING;
INSERT INTO locations(id,company_id,code,name) VALUES (101,1,'SRC','Source'),(102,1,'DST','Destination'),(201,2,'SRC2','Source'),(202,2,'DST2','Destination');
INSERT INTO ledger_accounts(id,company_id,code,name,account_type) VALUES (5000,1,'LOAN','Creditor','Loans'),(5001,1,'INV','Inventory','Asset'),(5002,1,'CASH','Cash','Cash'),(6000,2,'LOAN','Other creditor','Loans'),(6001,2,'INV','Other inventory','Asset');
INSERT INTO vouchers(id,company_id,voucher_number,voucher_type,voucher_date,total_amount,currency,source_module,description) VALUES
(24082,1,'ST-1-2026-000046','Stock Transfer','2026-12-23',0,'USD','ERP','Fixture transfer'),
(24083,1,'JV-1-2026-000101','Journal','2026-12-23',950,'USD','STOCK_TRANSFER_ORDER_CHARGES','Stock Transfer Order charges'),
(24084,1,'JV-1-2026-000102','Journal','2026-12-23',950,'USD','STOCK_TRANSFER_ORDER_CHARGE_CORRECTION','Stock Transfer Order charge reversal - ST-1-2026-000046'),
(24085,1,'PV-1-2026-000091','Payment','2026-12-23',900,'USD','ERP','Independent payment'),
(24086,2,'JV-2-2026-000101','Journal','2026-12-23',950,'USD','STOCK_TRANSFER_ORDER_CHARGES','Other company'),
(24087,2,'JV-2-2026-000102','Journal','2026-12-23',950,'USD','STOCK_TRANSFER_ORDER_CHARGE_CORRECTION','Other company');
INSERT INTO stock_transfer_vouchers(id,voucher_id,destination_location_id,source_location_id,inventory_applied,workflow_origin,charge_voucher_id,charge_posting,charge_lifecycle) VALUES (8000,24082,102,101,true,'stock_transfer_order',24083,'{}','{"status":"reversed","revision":2,"lastJournalId":24084}');
INSERT INTO accounting_posting_requests(company_id,idempotency_key,request_fingerprint,source_id,source_type,voucher_id) VALUES (1,'fixture1','fixture','8000:1','stock-transfer-order-charges',24083),(1,'fixture2','fixture','8000:2','stock-transfer-order-charge-correction',24084);
INSERT INTO voucher_entries(company_id,voucher_id,ledger_account_id,debit_amount,credit_amount,base_debit_amount,base_credit_amount,transaction_currency,transaction_debit_amount,transaction_credit_amount,historical_exchange_rate,rate_convention)
SELECT company,voucher,account,debit,credit,debit,credit,'USD',debit,credit,1,'IDENTITY' FROM (VALUES
(1,24083,5001,950,0),(1,24083,5000,0,950),(1,24084,5000,950,0),(1,24084,5001,0,950),(1,24085,5000,900,0),(1,24085,5002,0,900),
(2,24086,6001,950,0),(2,24086,6000,0,950),(2,24087,6000,950,0),(2,24087,6001,0,950)) AS x(company,voucher,account,debit,credit);
SET session_replication_role=origin;
