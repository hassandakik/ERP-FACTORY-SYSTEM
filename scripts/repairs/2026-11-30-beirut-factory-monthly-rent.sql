-- Manual, tenant-scoped historical repair. NOT a migration.
-- Evidence read from production on 2026-11-30. Back up and run as ONE script
-- in an authorized writable SQL session. The default ROLLBACK is a dry run;
-- review the notices and then run the complete script with final COMMIT.
-- Contract 11 ("test") and 12 ("test3") are excluded from real rent totals
-- but not deleted or altered. If either was real, do not apply.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
SELECT set_config('app.current_company_id','12',true),
       set_config('app.company_scope_maintenance','off',true),
       set_config('app.authorized_company_ids','',true),
       set_config('app.current_actor','system:beirut-rent-monthly-20261130',true),
       set_config('app.current_actor_name','Reviewed Factory rent reconciliation',true),
       set_config('app.audit_reason','Correct historical rental timing; recognize source-backed warehouse advance; preserve original payments',true);
DO $repair$
DECLARE
  may_id integer;
  oct_id integer;
  nov_id integer;
  actual numeric[];
  expected numeric[];
  control numeric[];
  before_payments text;
  before_cash text;
  before_months text;
  after_payments text;
  after_cash text;
  after_months text;
  n integer;
  baseline CONSTANT numeric[] := ARRAY[0,20000,20000,20000,0,40000,33000,25500,28616.67,26116.67,22200]::numeric[];
  target CONSTANT numeric[] := ARRAY[0,20000,20000,20000,20000,20000,25500,25500,28616.67,28616.67,28616.67]::numeric[];
BEGIN
  IF current_database()<>'erp_db_qscj_64lv_e7rz_8744_2lm3' OR
     NOT EXISTS(SELECT 1 FROM companies WHERE id=12 AND name='HMD INT GROUP - BEIRUT' AND company_type='factory')
  THEN RAISE EXCEPTION 'RENT_WRONG_DATABASE_OR_COMPANY'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('beirut-rent-monthly-20261130'));
  IF EXISTS(SELECT 1 FROM fiscal_period_closures WHERE company_id=12 AND status='CLOSED' AND period_end_date>=DATE '2026-05-01')
  THEN RAISE EXCEPTION 'RENT_CLOSED_PERIOD'; END IF;
  PERFORM 1 FROM property_contracts WHERE company_id=12 AND id IN(10,11,12,34,40,45) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM property_monthly_ledger WHERE company_id=12 AND id IN(136473,136474,695945,695946,695947,889178) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM property_payments WHERE company_id=12 AND voucher_id IN(8855,10550,14318) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM vouchers WHERE company_id=12 AND id IN(8639,8855,8856,10550,13022,13026,13961,14318,15565,17109,17790) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM voucher_entries WHERE company_id=12 AND voucher_id IN(8639,8855,8856,10550,13022,13026,13961,14318,15565,17109,17790) ORDER BY id FOR UPDATE;
  IF EXISTS(SELECT 1 FROM vouchers WHERE company_id=12 AND voucher_number IN('FACTORY-RENT-REPAIR-202605-L9','FACTORY-RENT-REPAIR-202610-FAMILY','FACTORY-RENT-REPAIR-202611-W5001'))
  THEN RAISE EXCEPTION 'RENT_ALREADY_APPLIED_OR_IDENTITY_CONFLICT'; END IF;
  IF (SELECT count(*) FROM ledger_accounts WHERE company_id=12 AND deleted_at IS NULL AND
    ((id=868 AND name='Rent Expense - Factory Shops' AND opening_balance=0)
     OR (id=2202 AND name='Prepaid Rent' AND account_type='Asset' AND opening_balance=0)
     OR (id=2220 AND name='Accrued Rent Payable' AND account_type='Liability' AND opening_balance=0)))<>3
  THEN RAISE EXCEPTION 'RENT_ACCOUNTS_CHANGED'; END IF;
  IF (SELECT count(*) FROM property_contracts c JOIN property_units u ON u.id=c.unit_id AND u.company_id=c.company_id
      WHERE c.company_id=12 AND c.module='FACTORY' AND c.status='ENDED' AND NOT u.active
        AND ((c.id=11 AND u.unit_number='test') OR(c.id=12 AND u.unit_number='test3')))<>2
      OR EXISTS(SELECT 1 FROM property_payments WHERE company_id=12 AND contract_id IN(11,12) AND posting_status='POSTED')
  THEN RAISE EXCEPTION 'RENT_TEST_CONTRACTS_CHANGED'; END IF;
  -- All real shop contract months (including ended L9 history).
  SELECT array_agg(coalesce(x.amount,0) ORDER BY p.mo) INTO expected
  FROM generate_series(1,11) p(mo) LEFT JOIN (
    SELECT m.month,sum(m.expected_amount) amount
    FROM property_monthly_ledger m JOIN property_units u ON u.id=m.unit_id AND u.company_id=m.company_id
    WHERE m.company_id=12 AND m.module='FACTORY' AND m.year=2026 AND m.contract_id NOT IN(11,12) AND u.unit_type='SHOP'
    GROUP BY m.month
  ) x ON x.month=p.mo;
  IF expected IS DISTINCT FROM target THEN RAISE EXCEPTION 'RENT_EXPECTED_CHANGED: %',expected; END IF;
  SELECT array_agg(coalesce(x.amount,0) ORDER BY p.mo) INTO actual
  FROM generate_series(1,11) p(mo) LEFT JOIN (
    SELECT extract(month FROM v.voucher_date)::int mo,sum(e.debit_amount-e.credit_amount) amount
    FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id AND v.company_id=e.company_id
    WHERE e.company_id=12 AND e.ledger_account_id=868 AND NOT v.optional AND v.deleted_at IS NULL AND v.voucher_date>=DATE '2026-01-01' AND v.voucher_date<DATE '2026-12-01' GROUP BY 1
  ) x USING(mo);
  IF actual IS DISTINCT FROM baseline THEN RAISE EXCEPTION 'RENT_EXPENSE_BASELINE_CHANGED: %',actual; END IF;
  SELECT ARRAY[coalesce(sum(e.debit_amount-e.credit_amount) FILTER(WHERE e.ledger_account_id=868),0),
    coalesce(sum(e.debit_amount-e.credit_amount) FILTER(WHERE e.ledger_account_id=2202),0),
    coalesce(sum(e.debit_amount-e.credit_amount) FILTER(WHERE e.ledger_account_id=2220),0),
    coalesce(sum(e.debit_amount-e.credit_amount) FILTER(WHERE e.ledger_account_id=993),0)]
    INTO control FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id AND v.company_id=e.company_id
    WHERE e.company_id=12 AND NOT v.optional AND v.deleted_at IS NULL;
  IF control IS DISTINCT FROM ARRAY[235433.34,22966.66,-20000,0]::numeric[]
  THEN RAISE EXCEPTION 'RENT_CONTROL_BALANCE_CHANGED: %',control; END IF;
  IF (SELECT count(*) FROM vouchers WHERE company_id=12 AND deleted_at IS NULL AND NOT optional AND currency='USD' AND
    ((id=8639 AND voucher_date=DATE '2026-06-03' AND total_amount=40000 AND voucher_type='Journal')
     OR(id=8855 AND voucher_date=DATE '2026-06-08' AND total_amount=100000 AND voucher_type='Payment')
     OR(id=8856 AND voucher_date=DATE '2026-06-08' AND total_amount=40000 AND voucher_type='Journal')
     OR(id=10550 AND voucher_date=DATE '2026-07-13' AND total_amount=15000 AND voucher_type='Payment')
     OR(id=14318 AND voucher_date=DATE '2026-09-21' AND total_amount=17000 AND voucher_type='Payment')
     OR(id=17109 AND voucher_date=DATE '2026-11-03' AND total_amount=5000 AND voucher_type='Journal')))<>6
  THEN RAISE EXCEPTION 'RENT_SOURCE_HEADERS_CHANGED'; END IF;
  -- Confirm exact source entry fingerprints and absence of additional lines.
  SELECT count(*) INTO n FROM voucher_entries e JOIN
    (VALUES(29738,8639,868,20000::numeric,0::numeric),(29739,8639,868,20000,0),
      (29740,8639,993,0,40000),(30501,8856,993,40000,0),(30502,8856,868,0,40000),
      (30499,8855,868,100000,0),(30500,8855,707,0,100000),
      (37877,10550,868,15000,0),(37878,10550,707,0,15000),
      (50668,14318,707,0,17000),(50669,14318,2220,1416.67,0),(50670,14318,2202,15583.33,0),
      (59727,17109,2202,5000,0),(59728,17109,868,0,5000))
      x(id,voucher,account,dr,cr) ON e.id=x.id AND e.voucher_id=x.voucher AND e.ledger_account_id=x.account
      AND e.debit_amount=x.dr AND e.credit_amount=x.cr WHERE e.company_id=12;
  IF n<>14 OR (SELECT count(*) FROM voucher_entries WHERE company_id=12 AND voucher_id IN(8639,8855,8856,10550,14318,17109))<>14
    OR (SELECT count(*) FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id AND v.company_id=e.company_id
        WHERE e.company_id=12 AND e.ledger_account_id=993 AND v.deleted_at IS NULL AND NOT v.optional)<>2
  THEN RAISE EXCEPTION 'RENT_SOURCE_LINES_CHANGED'; END IF;
  IF (SELECT count(*) FROM property_monthly_ledger WHERE company_id=12 AND module='FACTORY' AND
    ((id=136473 AND contract_id=10 AND year=2026 AND month=5 AND expected_amount=20000 AND paid_amount=20000 AND accrual_voucher_id=8639)
     OR(id=136474 AND contract_id=10 AND year=2026 AND month=6 AND expected_amount=20000 AND paid_amount=20000 AND accrual_voucher_id=8639)
     OR(id=695945 AND contract_id=34 AND year=2026 AND month=10 AND expected_amount=2500 AND paid_amount=2500 AND accrual_voucher_id IS NULL AND NOT used_prepaid_account AND NOT used_advance_account)
     OR(id=889178 AND contract_id=40 AND year=2026 AND month=11 AND expected_amount=1416.67 AND paid_amount=1416.67 AND accrual_voucher_id IS NULL AND used_prepaid_account AND NOT used_advance_account AND notes LIKE '[RENT_RECOGNITION_HOLD]%')))<>4
  THEN RAISE EXCEPTION 'RENT_MONTH_SOURCE_CHANGED'; END IF;
  IF (SELECT count(*) FROM property_payments WHERE company_id=12 AND posting_status='POSTED' AND
    ((id=248 AND voucher_id=8855 AND ledger_row_id=136473 AND amount=20000 AND payment_date=DATE '2026-06-08')
     OR(id=249 AND voucher_id=8855 AND ledger_row_id=136474 AND amount=20000 AND payment_date=DATE '2026-06-08')
     OR(id=300 AND voucher_id=10550 AND ledger_row_id=695945 AND amount=2500 AND payment_date=DATE '2026-07-13')
     OR(id=399 AND voucher_id=14318 AND ledger_row_id=889178 AND amount=1416.67 AND payment_date=DATE '2026-09-21')))<>4
  THEN RAISE EXCEPTION 'RENT_PAYMENT_SOURCE_CHANGED'; END IF;
  IF EXISTS(SELECT 1 FROM accounting_open_item_matches WHERE charge_entry_id IN(29738,29740,30501,59727,59728) OR settlement_entry_id IN(29738,29740,30501,59727,59728))
     OR EXISTS(SELECT 1 FROM accounting_cash_bank_matches WHERE voucher_entry_id IN(29738,29740,30501,59727,59728))
     OR EXISTS(SELECT 1 FROM cost_center_allocations WHERE voucher_entry_id IN(29738,29740,30501,59727,59728))
     OR EXISTS(SELECT 1 FROM cost_center_source_overrides WHERE voucher_entry_id IN(29738,29740,30501,59727,59728))
     OR EXISTS(SELECT 1 FROM accounting_rental_expense_links WHERE voucher_id IN(8639,8856,17109))
     OR EXISTS(SELECT 1 FROM accounting_posting_requests WHERE company_id=12 AND voucher_id IN(8639,8856,17109))
     OR EXISTS(SELECT 1 FROM vouchers WHERE company_id=12 AND reversal_of_voucher_id IN(8639,8856,17109) AND deleted_at IS NULL)
  THEN RAISE EXCEPTION 'RENT_DEPENDENCIES_CHANGED'; END IF;
  SELECT md5(coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.id)::text,'')) INTO before_payments FROM property_payments p WHERE p.company_id=12;
  SELECT md5(coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.id)::text,'')) INTO before_cash FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id AND v.company_id=e.company_id WHERE e.company_id=12 AND v.voucher_type IN('Payment','Receipt');
  SELECT md5(coalesce(jsonb_agg(jsonb_build_array(m.id,m.expected_amount,m.paid_amount) ORDER BY m.id)::text,'')) INTO before_months FROM property_monthly_ledger m WHERE m.company_id=12;
  -- Split grouped May/June accrual; migrate its retired AP account and clearing
  -- to the valid existing payable. Existing cash and original payment unchanged.
  INSERT INTO vouchers(company_id,voucher_type,voucher_number,voucher_date,description,total_amount,optional,currency,exchange_rate,source_module)
    VALUES(12,'Journal','FACTORY-RENT-REPAIR-202605-L9',DATE '2026-05-01','Rent accrual - MAIN FACTORY L9 - 05/2026 (split from 8639)',20000,false,'USD',1,'FACTORY') RETURNING id INTO may_id;
  UPDATE voucher_entries SET voucher_id=may_id WHERE company_id=12 AND id=29738;
  UPDATE voucher_entries SET ledger_account_id=2220,credit_amount=20000,base_credit_amount=20000,transaction_credit_amount=20000,transaction_currency='USD',base_debit_amount=0,transaction_debit_amount=0,historical_exchange_rate=1,rate_convention='IDENTITY',
    narration='Rent accrual - MAIN FACTORY L9 - 06/2026' WHERE company_id=12 AND id=29740;
  UPDATE voucher_entries SET ledger_account_id=2220 WHERE company_id=12 AND id=30501;
  INSERT INTO voucher_entries(company_id,voucher_id,ledger_account_id,debit_amount,credit_amount,narration)
    VALUES(12,may_id,2220,0,20000,'Rent accrual - MAIN FACTORY L9 - 05/2026');
  UPDATE vouchers SET total_amount=20000,description='Rent accrual - MAIN FACTORY L9 - 06/2026 (May split to separate journal)' WHERE company_id=12 AND id=8639;
  UPDATE property_monthly_ledger SET accrual_voucher_id=may_id WHERE company_id=12 AND id=136473;
  -- Reclassify the remaining three family-apartment months at the original
  -- July payment date. Existing July/Aug/Sept reclassification journals stay.
  UPDATE vouchers SET voucher_date=DATE '2026-07-13',total_amount=7500,
    description='Family Apartment: Oct-Dec prepaid reclassification of original July payment 10550; cash unchanged' WHERE company_id=12 AND id=17109;
  UPDATE voucher_entries SET debit_amount=7500,base_debit_amount=7500,transaction_debit_amount=7500,
    narration='Oct-Dec 2026 Family Apartment prepaid; original payment 10550' WHERE company_id=12 AND id=59727;
  UPDATE voucher_entries SET credit_amount=7500,base_credit_amount=7500,transaction_credit_amount=7500,
    narration='Correct early recognition of Oct-Dec rent; original payment 10550' WHERE company_id=12 AND id=59728;
  INSERT INTO vouchers(company_id,voucher_type,voucher_number,voucher_date,description,total_amount,optional,currency,exchange_rate,source_module)
    VALUES(12,'Journal','FACTORY-RENT-REPAIR-202610-FAMILY',DATE '2026-10-15','Prepaid rent recognized - FAMILY APPARMENT - 10/2026',2500,false,'USD',1,'FACTORY') RETURNING id INTO oct_id;
  INSERT INTO voucher_entries(company_id,voucher_id,ledger_account_id,debit_amount,credit_amount,narration)
    VALUES(12,oct_id,868,2500,0,'Prepaid rent recognized - FAMILY APPARMENT - 10/2026'),
          (12,oct_id,2202,0,2500,'October prepaid rent from payment 10550');
  UPDATE property_monthly_ledger SET accrual_voucher_id=oct_id,used_prepaid_account=true,
    notes='October 2026 rent recognized against original July advance voucher 10550; historical reconciliation.' WHERE company_id=12 AND id=695945;
  -- Warehouse November: earlier hold is now obsolete. Live prepaid balance
  -- 22966.66 less the documented November charge equals rental credit 21549.99.
  INSERT INTO vouchers(company_id,voucher_type,voucher_number,voucher_date,description,total_amount,optional,currency,exchange_rate,source_module)
    VALUES(12,'Journal','FACTORY-RENT-REPAIR-202611-W5001',DATE '2026-11-09','Prepaid rent recognized - WAREHOUSE 5001 - 11/2026',1416.67,false,'USD',1,'FACTORY') RETURNING id INTO nov_id;
  INSERT INTO voucher_entries(company_id,voucher_id,ledger_account_id,debit_amount,credit_amount,narration)
    VALUES(12,nov_id,868,1416.67,0,'Prepaid rent recognized - WAREHOUSE 5001 - 11/2026'),
          (12,nov_id,2202,0,1416.67,'November prepaid rent from payment 14318');
  UPDATE property_monthly_ledger SET accrual_voucher_id=nov_id,
    notes='Historical hold resolved 2026-11-30: original September advance 14318 funds November; expected and paid both 1416.67; reconciled prepaid 21549.99.' WHERE company_id=12 AND id=889178;
  SELECT array_agg(coalesce(x.amount,0) ORDER BY p.mo) INTO actual
  FROM generate_series(1,11) p(mo) LEFT JOIN (
    SELECT extract(month FROM v.voucher_date)::int mo,sum(e.debit_amount-e.credit_amount) amount
    FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id AND v.company_id=e.company_id
    WHERE e.company_id=12 AND e.ledger_account_id=868 AND NOT v.optional AND v.deleted_at IS NULL AND v.voucher_date>=DATE '2026-01-01' AND v.voucher_date<DATE '2026-12-01' GROUP BY 1
  ) x USING(mo);
  IF actual IS DISTINCT FROM target THEN RAISE EXCEPTION 'RENT_POSTCHECK_MONTHLY: %',actual; END IF;
  SELECT ARRAY[coalesce(sum(e.debit_amount-e.credit_amount) FILTER(WHERE e.ledger_account_id=868),0),
    coalesce(sum(e.debit_amount-e.credit_amount) FILTER(WHERE e.ledger_account_id=2202),0),
    coalesce(sum(e.debit_amount-e.credit_amount) FILTER(WHERE e.ledger_account_id=2220),0),
    coalesce(sum(e.debit_amount-e.credit_amount) FILTER(WHERE e.ledger_account_id=993),0)]
    INTO control FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id AND v.company_id=e.company_id
    WHERE e.company_id=12 AND NOT v.optional AND v.deleted_at IS NULL;
  IF control IS DISTINCT FROM ARRAY[236850.01,21549.99,-20000,0]::numeric[]
  THEN RAISE EXCEPTION 'RENT_POSTCHECK_CONTROL: %',control; END IF;
  SELECT md5(coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.id)::text,'')) INTO after_payments FROM property_payments p WHERE p.company_id=12;
  SELECT md5(coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.id)::text,'')) INTO after_cash FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id AND v.company_id=e.company_id WHERE e.company_id=12 AND v.voucher_type IN('Payment','Receipt');
  SELECT md5(coalesce(jsonb_agg(jsonb_build_array(m.id,m.expected_amount,m.paid_amount) ORDER BY m.id)::text,'')) INTO after_months FROM property_monthly_ledger m WHERE m.company_id=12;
  IF before_payments IS DISTINCT FROM after_payments OR before_cash IS DISTINCT FROM after_cash OR before_months IS DISTINCT FROM after_months
  THEN RAISE EXCEPTION 'RENT_POSTCHECK_PAYMENT_OR_EXPECTED_CHANGED'; END IF;
  IF EXISTS(SELECT 1 FROM vouchers v JOIN voucher_entries e ON e.voucher_id=v.id AND e.company_id=v.company_id
    WHERE v.company_id=12 AND v.id IN(8639,8856,17109,may_id,oct_id,nov_id)
    GROUP BY v.id,v.total_amount HAVING sum(e.debit_amount)<>sum(e.credit_amount) OR sum(e.debit_amount)<>v.total_amount)
  THEN RAISE EXCEPTION 'RENT_POSTCHECK_UNBALANCED'; END IF;
  INSERT INTO audit_log(user_id,username,company_id,action,table_name,record_id,reason,changes)
    SELECT 'system:beirut-rent-monthly-20261130','system',12,'repair',x.tbl,x.id,
      'Monthly rent recognition corrected from original sources; no payment/cash or expected/paid amounts changed.',
      jsonb_build_object('baseline',baseline,'target',target,'prepaid_before',22966.66,'prepaid_after',21549.99)
    FROM (VALUES('vouchers',8639),('vouchers',8856),('vouchers',17109),('vouchers',may_id),('vouchers',oct_id),('vouchers',nov_id),
      ('property_monthly_ledger',136473),('property_monthly_ledger',695945),('property_monthly_ledger',889178)) x(tbl,id);
  RAISE NOTICE 'PASS: months %; expense 236850.01; prepaid 21549.99; payable 20000 credit; original payments unchanged; new journals %, %, %',actual,may_id,oct_id,nov_id;
END;
$repair$;
SET CONSTRAINTS ALL IMMEDIATE;
-- Dry-run default; change to COMMIT only after backup and successful review.
ROLLBACK;
