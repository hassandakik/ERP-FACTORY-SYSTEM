-- HMD INT GROUP - BEIRUT, company 12, November 2026 L9 only.
-- MANUAL REPAIR, not a startup migration. Back up first.
-- User confirmed on 2026-11-26 that payment #17555 was a test and intentionally
-- cancelled. It is not a real settlement. The two L9 contracts are treated
-- as one November obligation based on the same tenant, location, rent and
-- overlapping period; do not apply if the accountant identifies two leases.
-- Execute only after backup and review in an authorized SQL session.
-- No new vouchers, no cash movements, no prepaid/guarantee changes.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SELECT set_config('app.company_scope_maintenance', 'off', true);
SELECT set_config('app.current_company_id', '12', true);
SELECT set_config('app.authorized_company_ids', '', true);
SELECT set_config('app.current_actor', 'system:beirut-l9-rent-20261126', true);
SELECT set_config('app.current_actor_name', 'Reviewed L9 rental source repair', true);
SELECT set_config('app.audit_reason', 'Retire orphan recognition 17556 after payment 17555 retirement; preserve original accrual 16951 and cash', true);

DO $repair$
DECLARE
  n integer;
  before_bal numeric[];
  after_bal numeric[];
  before_count bigint;
  after_count bigint;
  before_prepaid numeric;
  after_prepaid numeric;
  before_rent_due numeric;
  after_rent_due numeric;
  old_payment jsonb;
  old_month jsonb;
  new_month jsonb;
  orphan_header jsonb;
  orphan_entries jsonb;
  retired_at timestamp := clock_timestamp();
BEGIN
  IF current_database() <> 'erp_db_qscj_64lv_e7rz_8744_2lm3'
     OR current_setting('app.current_company_id', true) <> '12'
     OR NOT EXISTS (SELECT 1 FROM companies WHERE id=12 AND name='HMD INT GROUP - BEIRUT' AND company_type='factory')
  THEN RAISE EXCEPTION 'L9_WRONG_DATABASE_OR_TENANT'; END IF;

  PERFORM pg_advisory_xact_lock(hashtext('beirut-l9-nov-2026-source-repair'));
  IF EXISTS (SELECT 1 FROM fiscal_period_closures WHERE company_id=12 AND status='CLOSED'
    AND period_end_date >= DATE '2026-11-01')
  THEN RAISE EXCEPTION 'L9_CLOSED_PERIOD'; END IF;

  -- Lock the only intended records, then recheck all evidence.
  PERFORM 1 FROM property_contracts WHERE company_id=12 AND id IN (10,45) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM property_monthly_ledger WHERE company_id=12 AND id IN (823753,897648,917369) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM property_payments WHERE company_id=12 AND (id=464 OR ledger_row_id IN (897648,917369)) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM vouchers WHERE company_id=12 AND id IN (16951,17555,17556) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM voucher_entries WHERE company_id=12 AND voucher_id IN (16951,17555,17556) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM accounting_posting_requests WHERE company_id=12 AND voucher_id IN (17555,17556) ORDER BY id FOR UPDATE;

  IF (SELECT count(*) FROM property_contracts c JOIN property_units u ON u.id=c.unit_id AND u.company_id=c.company_id
      WHERE c.company_id=12 AND c.module='FACTORY' AND c.tenant_name='HASSAN DAKIK' AND c.rental_amount=20000 AND
      ((c.id=10 AND c.unit_id=44 AND c.status='ENDED' AND c.end_date=DATE '2026-11-06' AND u.active=false)
       OR (c.id=45 AND c.unit_id=72 AND c.status='ACTIVE' AND c.start_date=DATE '2026-11-01' AND u.active=true)))<>2
  THEN RAISE EXCEPTION 'L9_CONTRACTS_CHANGED'; END IF;

  IF (SELECT count(*) FROM ledger_accounts WHERE company_id=12 AND deleted_at IS NULL AND
    ((id=4291 AND name='Advance Rent Paid' AND account_type='Asset' AND opening_balance=0)
      OR (id=2202 AND name='Prepaid Rent' AND account_type='Asset' AND opening_balance=0)
      OR (id=2220 AND name='Accrued Rent Payable' AND account_type='Liability' AND opening_balance=0)
      OR (id=868 AND name='Rent Expense - Factory Shops')
      OR (id=707 AND name='Cash')))<>5
  THEN RAISE EXCEPTION 'L9_ACCOUNTS_CHANGED'; END IF;

  IF NOT EXISTS (SELECT 1 FROM vouchers WHERE company_id=12 AND id=17555
      AND voucher_number='RENT-20261111-c65f33b24019919aa007~DEL17555'
      AND deleted_at IS NOT NULL AND optional=false AND currency='USD' AND voucher_type='Payment'
      AND voucher_date=DATE '2026-11-11' AND total_amount=20000)
  THEN RAISE EXCEPTION 'L9_ORIGINAL_PAYMENT_CHANGED'; END IF;

  IF NOT EXISTS (SELECT 1 FROM vouchers WHERE company_id=12 AND id=16951
      AND voucher_number='JV-12-2026-000015' AND deleted_at IS NULL AND optional=false
      AND voucher_type='Journal' AND voucher_date=DATE '2026-11-01' AND currency='USD' AND total_amount=20600)
  THEN RAISE EXCEPTION 'L9_ORIGINAL_ACCRUAL_CHANGED'; END IF;

  -- Exact accounting fingerprint, including the shared AMMAR recognition.
  SELECT count(*) INTO n FROM voucher_entries e WHERE company_id=12 AND (
    (voucher_id=16951 AND id=59240 AND ledger_account_id=868 AND debit_amount=20000 AND credit_amount=0)
    OR (voucher_id=16951 AND id=59241 AND ledger_account_id=868 AND debit_amount=600 AND credit_amount=0)
    OR (voucher_id=16951 AND id=59242 AND ledger_account_id=2202 AND debit_amount=0 AND credit_amount=600)
    OR (voucher_id=16951 AND id=59243 AND ledger_account_id=2220 AND debit_amount=0 AND credit_amount=20000)
    OR (voucher_id=17555 AND id=61207 AND ledger_account_id=4291 AND debit_amount=20000 AND credit_amount=0)
    OR (voucher_id=17555 AND id=61208 AND ledger_account_id=707 AND debit_amount=0 AND credit_amount=20000)
    OR (voucher_id=17556 AND id=61203 AND ledger_account_id=868 AND debit_amount=20000 AND credit_amount=0)
    OR (voucher_id=17556 AND id=61204 AND ledger_account_id=4291 AND debit_amount=0 AND credit_amount=20000));
  IF n<>8 OR (SELECT count(*) FROM voucher_entries WHERE company_id=12 AND voucher_id IN (16951,17555,17556))<>8
  THEN RAISE EXCEPTION 'L9_VOUCHER_LINES_CHANGED'; END IF;

  IF EXISTS (SELECT 1 FROM vouchers WHERE company_id=12 AND reversal_of_voucher_id IN (16951,17555,17556) AND deleted_at IS NULL)
    OR EXISTS (SELECT 1 FROM inter_company_transfers WHERE (from_company_id=12 OR to_company_id=12)
      AND (source_payment_id=464 OR from_voucher_id IN (17555,17556) OR to_voucher_id IN (17555,17556)))
    OR EXISTS (SELECT 1 FROM factory_daybook_entries WHERE company_id=12 AND reference_table='vouchers'
      AND reference_id IN (17555,17556))
  THEN RAISE EXCEPTION 'L9_OTHER_ACCOUNTING_DEPENDENCY'; END IF;

  -- Idempotent re-run: the exact post-repair source state is a no-op.
  IF EXISTS (SELECT 1 FROM vouchers WHERE company_id=12 AND id=17556 AND deleted_at IS NOT NULL
      AND voucher_number='ADV-REC-20261111-c65f33b24019919aa007~DEL17556')
    AND EXISTS (SELECT 1 FROM property_payments WHERE company_id=12 AND id=464 AND posting_status='VOID' AND voucher_id=17555)
    AND EXISTS (SELECT 1 FROM property_monthly_ledger WHERE company_id=12 AND id=917369
      AND paid_amount=0 AND accrual_voucher_id=16951 AND used_advance_account=false)
    AND EXISTS (SELECT 1 FROM property_monthly_ledger WHERE company_id=12 AND id=897648
      AND expected_amount=0 AND accrual_voucher_id IS NULL)
  THEN RAISE NOTICE 'L9 already repaired; no changes'; RETURN; END IF;

  IF NOT EXISTS (SELECT 1 FROM vouchers WHERE company_id=12 AND id=17556
    AND voucher_number='ADV-REC-20261111-c65f33b24019919aa007'
    AND deleted_at IS NULL AND optional=false AND voucher_type='Journal' AND currency='USD'
    AND voucher_date=DATE '2026-11-11' AND total_amount=20000)
  THEN RAISE EXCEPTION 'L9_RECOGNITION_CHANGED'; END IF;

  IF (SELECT count(*) FROM property_monthly_ledger WHERE company_id=12 AND module='FACTORY' AND year=2026 AND month=11 AND
      ((id=823753 AND contract_id=38 AND expected_amount=600 AND paid_amount=600 AND accrual_voucher_id=16951 AND used_prepaid_account=true)
       OR (id=897648 AND contract_id=10 AND expected_amount=20000 AND paid_amount=0 AND accrual_voucher_id=16951 AND used_advance_account=false AND used_prepaid_account=false)
       OR (id=917369 AND contract_id=45 AND expected_amount=20000 AND paid_amount=20000 AND accrual_voucher_id=17556 AND used_advance_account=true AND used_prepaid_account=false)))<>3
    OR (SELECT count(*) FROM property_monthly_ledger WHERE company_id=12 AND (accrual_voucher_id IN (16951,17556) OR voucher_id IN (16951,17555,17556)))<>3
  THEN RAISE EXCEPTION 'L9_MONTHS_CHANGED'; END IF;

  IF (SELECT count(*) FROM property_payments WHERE company_id=12 AND
      (ledger_row_id IN (897648,917369) OR voucher_id IN (17555,17556)))<>1
    OR NOT EXISTS (SELECT 1 FROM property_payments WHERE company_id=12 AND module='FACTORY' AND id=464
      AND contract_id=45 AND unit_id=72 AND ledger_row_id=917369 AND voucher_id=17555
      AND amount=20000 AND payment_date=DATE '2026-11-11' AND for_year=2026 AND for_month=11 AND posting_status='POSTED'
      AND payment_group_id='PG2-c13ee945ed9cdf81f3c3f7c1840b4b0f-c65f33b24019919aa007')
  THEN RAISE EXCEPTION 'L9_PAYMENT_CHANGED'; END IF;

  IF (SELECT count(*) FROM accounting_posting_requests WHERE company_id=12 AND voucher_id=17556)<>1
    OR NOT EXISTS (SELECT 1 FROM accounting_posting_requests WHERE company_id=12 AND voucher_id=17556 AND id=4125
      AND idempotency_key='rental-payment:12:PG2-c13ee945ed9cdf81f3c3f7c1840b4b0f-c65f33b24019919aa007:advance-recognition')
  THEN RAISE EXCEPTION 'L9_POSTING_IDENTITY_CHANGED'; END IF;

  SELECT ARRAY[
    coalesce(sum(e.debit_amount-e.credit_amount) FILTER (WHERE e.ledger_account_id=707),0),
    coalesce(sum(e.debit_amount-e.credit_amount) FILTER (WHERE e.ledger_account_id=2202),0),
    coalesce(sum(e.debit_amount-e.credit_amount) FILTER (WHERE e.ledger_account_id=2220),0),
    coalesce(sum(e.debit_amount-e.credit_amount) FILTER (WHERE e.ledger_account_id=4291),0),
    coalesce(sum(e.debit_amount-e.credit_amount) FILTER (WHERE e.ledger_account_id=868),0)]
  INTO before_bal FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id AND v.company_id=e.company_id
  WHERE e.company_id=12 AND v.deleted_at IS NULL AND v.optional=false;
  IF before_bal[4]<>-20000 OR before_bal[3]<>-20000
  THEN RAISE EXCEPTION 'L9_CONTROL_BALANCES_CHANGED: %',before_bal; END IF;
  SELECT count(*) INTO before_count FROM vouchers WHERE company_id=12;

  -- Reproduce the live Factory rental report on the audited business date.
  -- All other contracts' credit must be preserved; the cancelled test payment
  -- must become outstanding rent, not a new prepaid balance.
  SELECT coalesce(sum(greatest(paid-due,0)),0),coalesce(sum(greatest(due-paid,0)),0)
  INTO before_prepaid,before_rent_due
  FROM (
    SELECT c.id,
      (SELECT coalesce(sum(m.expected_amount),0) FROM property_monthly_ledger m
       WHERE m.company_id=12 AND m.contract_id=c.id AND
       make_date(m.year,m.month,1)+(least(extract(day from c.start_date)::int,
         extract(day from (make_date(m.year,m.month,1)+interval '1 month - 1 day'))::int)-1)<=DATE '2026-11-26') AS due,
      (SELECT coalesce(sum(p.amount),0) FROM property_payments p WHERE p.company_id=12
       AND p.contract_id=c.id AND p.posting_status='POSTED' AND p.ledger_row_id IS NOT NULL
       AND p.payment_date<=DATE '2026-11-26') AS paid
    FROM property_contracts c JOIN property_units u ON u.id=c.unit_id AND u.company_id=c.company_id
    WHERE c.company_id=12 AND c.module='FACTORY' AND c.status='ACTIVE' AND u.active AND u.unit_type='SHOP'
  ) rent;
  IF before_prepaid<>21549.99 OR before_rent_due<>0
  THEN RAISE EXCEPTION 'L9_OPERATIONAL_BASELINE_CHANGED prepaid=% due=%',before_prepaid,before_rent_due; END IF;

  SELECT to_jsonb(p) INTO old_payment FROM property_payments p WHERE p.id=464 AND p.company_id=12;
  SELECT to_jsonb(m) INTO old_month FROM property_monthly_ledger m WHERE m.id=897648 AND m.company_id=12;
  SELECT to_jsonb(m) INTO new_month FROM property_monthly_ledger m WHERE m.id=917369 AND m.company_id=12;
  SELECT to_jsonb(v) INTO orphan_header FROM vouchers v WHERE v.id=17556 AND v.company_id=12;
  SELECT jsonb_agg(to_jsonb(e) ORDER BY id) INTO orphan_entries FROM voucher_entries e WHERE voucher_id=17556 AND company_id=12;

  -- Preserve the deleted payment and its audit history; the stray recognition
  -- is retired in the same way as the canonical retirement service.
  UPDATE vouchers SET deleted_at=retired_at, original_voucher_number=coalesce(original_voucher_number,voucher_number),
    voucher_number=voucher_number||'~DEL17556'
    WHERE company_id=12 AND id=17556 AND deleted_at IS NULL;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'L9_RETIRE_COUNT'; END IF;
  UPDATE accounting_posting_requests SET idempotency_key=idempotency_key||'#retired:17556'
    WHERE company_id=12 AND id=4125 AND voucher_id=17556;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'L9_IDENTITY_COUNT'; END IF;

  UPDATE property_payments SET posting_status='VOID' WHERE company_id=12 AND id=464 AND posting_status='POSTED';
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'L9_PAYMENT_COUNT'; END IF;

  -- One November charge, transferred from the retired unit's November row
  -- to the replacement unit. The shared original journal and AMMAR row stay.
  UPDATE property_monthly_ledger SET expected_amount=0, accrual_voucher_id=NULL,
    notes=concat_ws(E'\n',nullif(notes,''),'November obligation carried to replacement L9 contract 45; original accrual #16951 retained.')
    WHERE company_id=12 AND id=897648 AND accrual_voucher_id=16951;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'L9_OLD_MONTH_COUNT'; END IF;
  UPDATE property_monthly_ledger SET paid_amount=0, accrual_voucher_id=16951,
    used_prepaid_account=false, used_advance_account=false
    WHERE company_id=12 AND id=917369 AND accrual_voucher_id=17556;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'L9_NEW_MONTH_COUNT'; END IF;

  SELECT ARRAY[
    coalesce(sum(e.debit_amount-e.credit_amount) FILTER (WHERE e.ledger_account_id=707),0),
    coalesce(sum(e.debit_amount-e.credit_amount) FILTER (WHERE e.ledger_account_id=2202),0),
    coalesce(sum(e.debit_amount-e.credit_amount) FILTER (WHERE e.ledger_account_id=2220),0),
    coalesce(sum(e.debit_amount-e.credit_amount) FILTER (WHERE e.ledger_account_id=4291),0),
    coalesce(sum(e.debit_amount-e.credit_amount) FILTER (WHERE e.ledger_account_id=868),0)]
  INTO after_bal FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id AND v.company_id=e.company_id
  WHERE e.company_id=12 AND v.deleted_at IS NULL AND v.optional=false;
  SELECT count(*) INTO after_count FROM vouchers WHERE company_id=12;
  SELECT coalesce(sum(greatest(paid-due,0)),0),coalesce(sum(greatest(due-paid,0)),0)
  INTO after_prepaid,after_rent_due
  FROM (
    SELECT c.id,
      (SELECT coalesce(sum(m.expected_amount),0) FROM property_monthly_ledger m
       WHERE m.company_id=12 AND m.contract_id=c.id AND
       make_date(m.year,m.month,1)+(least(extract(day from c.start_date)::int,
         extract(day from (make_date(m.year,m.month,1)+interval '1 month - 1 day'))::int)-1)<=DATE '2026-11-26') AS due,
      (SELECT coalesce(sum(p.amount),0) FROM property_payments p WHERE p.company_id=12
       AND p.contract_id=c.id AND p.posting_status='POSTED' AND p.ledger_row_id IS NOT NULL
       AND p.payment_date<=DATE '2026-11-26') AS paid
    FROM property_contracts c JOIN property_units u ON u.id=c.unit_id AND u.company_id=c.company_id
    WHERE c.company_id=12 AND c.module='FACTORY' AND c.status='ACTIVE' AND u.active AND u.unit_type='SHOP'
  ) rent;
  IF after_prepaid<>before_prepaid OR after_rent_due<>before_rent_due+20000
  THEN RAISE EXCEPTION 'L9_OPERATIONAL_POSTCHECK_FAILED prepaid=% due=%',after_prepaid,after_rent_due; END IF;
  IF after_bal[1]<>before_bal[1] OR after_bal[2]<>before_bal[2] OR after_bal[3]<>before_bal[3]
    OR after_bal[4]<>0 OR after_bal[5]<>before_bal[5]-20000 OR after_count<>before_count
  THEN RAISE EXCEPTION 'L9_POSTCHECK_FAILED before=% after=%',before_bal,after_bal; END IF;

  INSERT INTO audit_log(user_id,username,company_id,action,table_name,record_id,record_identifier,reason,changes)
  VALUES
    ('system:beirut-l9-rent-20261126','Reviewed L9 rental source repair',12,'delete','vouchers',17556,
      'ADV-REC-20261111-c65f33b24019919aa007','Orphan recognition of retired rental payment',
      jsonb_build_object('softDelete',jsonb_build_object('new',true),'voucher',jsonb_build_object('old',orphan_header),
        'entries',jsonb_build_object('old',orphan_entries),'postingIdentityReleased',jsonb_build_object('new',1))),
    ('system:beirut-l9-rent-20261126','Reviewed L9 rental source repair',12,'repair','property_payments',464,
      'Deleted November L9 payment','Preserve original payment as VOID',jsonb_build_object('old',old_payment,'new',(SELECT to_jsonb(p) FROM property_payments p WHERE id=464 AND company_id=12))),
    ('system:beirut-l9-rent-20261126','Reviewed L9 rental source repair',12,'repair','property_monthly_ledger',897648,
      'Retired L9 November month','Move same obligation to replacement unit',jsonb_build_object('old',old_month,'new',(SELECT to_jsonb(m) FROM property_monthly_ledger m WHERE id=897648 AND company_id=12))),
    ('system:beirut-l9-rent-20261126','Reviewed L9 rental source repair',12,'repair','property_monthly_ledger',917369,
      'Active L9 November month','Link existing payable accrual; no new journal',jsonb_build_object('old',new_month,'new',(SELECT to_jsonb(m) FROM property_monthly_ledger m WHERE id=917369 AND company_id=12)));
  RAISE NOTICE 'L9 source repair passed. Cash/prepaid/payable preserved, advance zero, expense reduced by 20000; no new vouchers.';
END
$repair$;
COMMIT;
