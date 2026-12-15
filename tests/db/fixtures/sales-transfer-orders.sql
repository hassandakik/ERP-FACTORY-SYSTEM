BEGIN;
SET LOCAL app.current_company_id='901';
SET LOCAL app.authorized_company_ids='901,902,903';
INSERT INTO companies(id,code,name,company_type) VALUES
  (901,'K1','Source','erp'),(902,'K2','Properties','properties'),(903,'K3','Destination','erp');
INSERT INTO users(id,username,password) VALUES ('kol-test','kol-test','disabled');
INSERT INTO suppliers(id,company_id,code,legal_name,email)
  SELECT i,i,'SUP'||i,'Partner '||i,'test@example.invalid' FROM generate_series(901,903) i;
INSERT INTO locations(id,company_id,code,name) VALUES
  (901,901,'A','A'),(904,901,'B','B'),(903,903,'C','C');
INSERT INTO stock_items(id,company_id,code,name,uom)
  SELECT i,i,'MIX','Mix','bale' FROM generate_series(901,903) i;
INSERT INTO ledger_accounts(id,company_id,code,name,account_type) VALUES
  (901,901,'SOLD_STOCK','Sold Stock','Expense'),(902,902,'AR','Receivable','Asset'),
  (903,903,'AP','Payable','Liability'),(904,903,'INVENTORY','Inventory','Asset'),(905,903,'GIT','Transit','Asset'),
  (906,902,'PURCHASES','Purchases','Expense'),(907,902,'SALES','Sales','Income'),
  (908,902,'COGS','Cost','Expense'),(909,902,'ACCRUAL','Accrual','Liability');
INSERT INTO vouchers(id,company_id,total_amount,voucher_date,voucher_number,voucher_type)
  VALUES (901,901,100,current_date,'S-1','Journal'),(902,901,100,current_date,'S-2','Journal'),
    (903,903,100,current_date,'S-3','Journal');
INSERT INTO voucher_entries(voucher_id,supplier_id,debit_amount,credit_amount)
  VALUES (901,901,100,0),(902,901,0,100);
INSERT INTO voucher_entries(voucher_id,ledger_account_id,debit_amount,credit_amount)
  VALUES (901,901,0,100),(902,901,100,0),(903,904,100,0),(903,905,0,100);
INSERT INTO containers(id,company_id,container_number,supplier_id,import_date,status)
  VALUES (902,902,'KOL-X',902,current_date,'OTW');
INSERT INTO purchase_orders(id,company_id,container_id,po_number,supplier_id,items_total)
  VALUES (902,902,902,'KOL-A',902,100),(903,903,902,'KOL-B',903,100);
INSERT INTO po_line_items(po_id,stock_item_id,item_name,quantity,rate,line_total)
  VALUES (902,902,'Mix',4,25,100),(903,903,'Mix',4,25,100);
INSERT INTO intercompany_relationship_policies(id,source_company_id,destination_company_id,relationship_type,
  source_receivable_account_id,destination_payable_account_id,destination_git_account_id,trade_enabled,
  destination_supplier_id,source_purchase_account_id,source_sales_account_id,source_cost_account_id,source_charge_accrual_account_id)
  VALUES(901,902,903,'container_trade',902,903,905,true,903,906,907,908,909);
INSERT INTO intercompany_trades(id,relationship_id,physical_container_id,source_company_id,
  destination_company_id,original_supplier_po_id,destination_po_id,state)
  VALUES (901,901,902,902,903,902,903,'active');
INSERT INTO intercompany_import_batches(id,source_company_id,file_name,file_sha256,request_fingerprint)
  VALUES (901,902,'KOL',repeat('a',64),repeat('b',64));
INSERT INTO intercompany_import_batch_containers(batch_id,container_number,destination_company_id,
  physical_container_id,trade_id,confirmed_landed_cost,charges_confirmed,charge_evidence_reference)
  VALUES (901,'KOL-X',903,902,901,100,true,'confirmed fixture');
INSERT INTO intercompany_destination_receipts(id,trade_id,relationship_id,destination_company_id,location_id,
  inventory_account_id,git_account_id,receipt_voucher_id,request_key,request_fingerprint,posting_date,
  landed_cost,arrival_evidence,reason,actor_user_id)
  VALUES(901,901,901,903,903,904,905,903,'receipt',repeat('c',64),current_date,100,'received KOL','test','kol-test');
INSERT INTO canonical_stock_movements(id,company_id,idempotency_key,location_id,movement_kind,occurred_at,
  quantity_delta,source_id,source_type,stock_item_id,unit_cost)
  VALUES(901,903,'kol-901',903,'receipt',now(),4,'901','intercompany-destination-receipt',903,25);
INSERT INTO intercompany_destination_receipt_items(receipt_id,stock_item_id,quantity,landed_value,value_moved,canonical_movement_id)
  VALUES(901,903,4,100,100,901);
SET CONSTRAINTS ALL IMMEDIATE;
SET CONSTRAINTS ALL DEFERRED;
