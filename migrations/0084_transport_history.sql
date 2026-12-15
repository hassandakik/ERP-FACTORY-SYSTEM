-- Propagate only the change in weighted average through the movement stream.
-- Inbound stock dilutes the difference. The last issue takes residual cents.
CREATE OR REPLACE FUNCTION public.ic_transport_stock_delta(co integer, sid integer, loc integer, mid bigint, diff numeric)
RETURNS numeric LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE inv record; m record; line record; remaining numeric:=diff; share numeric;
        qty numeric; sold numeric:=0; target numeric; child numeric; n int; occurrence int; signed_total numeric;
BEGIN
 IF pg_trigger_depth()<>1 OR nullif(current_setting('app.transport_receipt',true),'') IS NULL THEN RAISE EXCEPTION 'Transport event required'; END IF;
 SELECT * INTO STRICT inv FROM inventory WHERE company_id=co AND stock_item_id=sid AND location_id=loc FOR UPDATE;
 SELECT inv.quantity-coalesce(sum(quantity_delta),0) INTO qty FROM canonical_stock_movements
   WHERE company_id=co AND stock_item_id=sid AND location_id=loc AND id>mid;
 IF qty<=0 THEN RAISE EXCEPTION 'Unresolved opening shortage for item %',sid; END IF;
 FOR m IN SELECT * FROM canonical_stock_movements WHERE company_id=co AND stock_item_id=sid
   AND location_id=loc AND id>mid ORDER BY id FOR UPDATE
 LOOP
   EXIT WHEN remaining=0;
   -- Ignore only complete, quantity-neutral hold/restore cycles for this receipt.
   IF m.source_type IN ('intercompany-periodic-stock-hold','intercompany-periodic-stock-hold-restore')
      AND m.source_id=current_setting('app.transport_receipt') AND NOT EXISTS (
        SELECT FROM canonical_stock_movements h WHERE h.company_id=co AND h.location_id=loc
          AND h.stock_item_id=sid AND h.id>mid AND h.source_id=m.source_id
          AND h.source_type IN ('intercompany-periodic-stock-hold','intercompany-periodic-stock-hold-restore')
        HAVING sum(h.quantity_delta)<>0)
   THEN CONTINUE; END IF;
   -- A replaced transfer and its exact inverse are history. Only the
   -- current issue can change the live transfer line or destination value.
   IF m.source_type='stock-transfer' AND EXISTS (
     SELECT FROM canonical_stock_movements x WHERE x.company_id=co AND x.location_id=loc
       AND x.stock_item_id=sid AND x.source_type=m.source_type AND x.source_id=m.source_id
       AND x.id>mid AND x.quantity_delta=-m.quantity_delta AND x.unit_cost=m.unit_cost
       AND ((x.id>m.id AND m.idempotency_key LIKE '%:issue:%' AND x.idempotency_key LIKE '%:reverse:%')
         OR (x.id<m.id AND x.idempotency_key LIKE '%:issue:%' AND m.idempotency_key LIKE '%:reverse:%'))
       AND NOT EXISTS (SELECT FROM canonical_stock_movements z WHERE z.company_id=co AND z.location_id=loc
         AND z.stock_item_id=sid AND z.id BETWEEN least(x.id,m.id)+1 AND greatest(x.id,m.id)-1))
   THEN CONTINUE; END IF;
   IF m.reversal_of_movement_id IS NOT NULL OR m.quantity_delta=0 OR qty+m.quantity_delta<0 THEN
     RAISE EXCEPTION 'Unresolved stock history for item %',sid;
   END IF;
   IF m.quantity_delta>0 THEN
     IF m.source_type NOT IN ('stock-transfer','intercompany-destination-receipt','container-offload','stock-adjustment')
       AND NOT (m.source_type='pos-sale' AND m.idempotency_key LIKE '%:reverse:%'
         AND EXISTS(SELECT FROM canonical_stock_movements prev WHERE prev.company_id=co AND prev.location_id=loc
          AND prev.stock_item_id=sid AND prev.source_type=m.source_type AND prev.source_id=m.source_id
          AND prev.id<mid AND prev.quantity_delta=-m.quantity_delta))
       THEN RAISE EXCEPTION 'Unverified inbound movement %',m.id; END IF;
     qty:=qty+m.quantity_delta;
     CONTINUE;
   END IF;
   share:=round(-m.quantity_delta*remaining/qty,2);
   qty:=qty+m.quantity_delta;
   remaining:=remaining-share;
   IF share=0 THEN CONTINUE; END IF;
   IF m.source_type='pos-sale' THEN
     -- Match repeated equal-quantity sale rows in issue order. Compare
     -- counts before indexing so missing lines cannot shift another sale.
     SELECT count(*) FILTER (WHERE x.id<m.id),count(*) INTO occurrence,n FROM canonical_stock_movements x
       WHERE x.company_id=co AND x.stock_item_id=sid AND x.location_id=loc AND x.id>mid
       AND x.source_type=m.source_type AND x.source_id=m.source_id AND x.quantity_delta=m.quantity_delta;
     SELECT s.*,v.voucher_date INTO STRICT line FROM sales_items s JOIN vouchers v ON v.id=s.voucher_id
       WHERE v.company_id=co AND v.location_id=loc AND v.id=m.source_id::integer AND v.deleted_at IS NULL
       AND NOT v.optional AND s.stock_item_id=sid AND s.quantity=-m.quantity_delta ORDER BY s.id LIMIT 1 OFFSET occurrence FOR UPDATE OF s,v;
     PERFORM erp_assert_management_date_open(co,line.voucher_date::date);
     PERFORM erp_assert_accounting_date_open(co,line.voucher_date::date);
     target:=line.value_moved+share;
     IF target IS NULL OR target<0 OR line.total_cost+share<0 OR abs(line.profit-line.total_sales+line.total_cost)>0.01
       OR n<>(SELECT count(*) FROM sales_items x WHERE x.voucher_id=line.voucher_id AND x.stock_item_id=sid
         AND x.quantity=-m.quantity_delta) THEN RAISE EXCEPTION 'Ambiguous sale %',line.id; END IF;
     UPDATE sales_items SET total_cost=total_cost+share,cost_price=round((total_cost+share)/quantity,2),
       profit=profit-share,value_moved=target WHERE id=line.id;
     sold:=sold+share;
   ELSIF m.source_type='stock-adjustment' THEN
     SELECT i.*,v.id vid,v.voucher_date,v.total_amount header INTO STRICT line FROM stock_adjustment_items i
       JOIN stock_adjustment_vouchers a ON a.id=i.adjustment_id JOIN vouchers v ON v.id=a.voucher_id
       WHERE i.adjustment_id=m.source_id::integer AND a.location_id=loc AND i.stock_item_id=sid
         AND i.quantity=m.quantity_delta AND v.company_id=co AND v.deleted_at IS NULL AND NOT v.optional
       FOR UPDATE OF i,v;
     PERFORM erp_assert_management_date_open(co,line.voucher_date::date);
     PERFORM erp_assert_accounting_date_open(co,line.voucher_date::date);
     target:=line.value_moved+share;
     SELECT sum(sign(quantity)*total_amount) INTO signed_total FROM stock_adjustment_items WHERE adjustment_id=line.adjustment_id;
     IF target IS NULL OR target<0 OR line.value_moved<>line.total_amount OR abs(signed_total)<>line.header
        OR sign(signed_total-share)<>sign(signed_total) OR (SELECT count(*) FROM voucher_entries WHERE voucher_id=line.vid)<>1
     THEN RAISE EXCEPTION 'Unverified stock adjustment'; END IF;
     UPDATE stock_adjustment_items SET value_moved=target,total_amount=target,rate=round(target/abs(quantity),2) WHERE id=line.id;
     UPDATE vouchers SET total_amount=abs(signed_total-share) WHERE id=line.vid AND company_id=co AND currency='USD';
     IF NOT FOUND THEN RAISE EXCEPTION 'Adjustment currency changed'; END IF;
     UPDATE voucher_entries SET debit_amount=greatest(share-signed_total,0),credit_amount=greatest(signed_total-share,0),
       base_debit_amount=greatest(share-signed_total,0),base_credit_amount=greatest(signed_total-share,0),
       transaction_debit_amount=greatest(share-signed_total,0),transaction_credit_amount=greatest(signed_total-share,0)
       WHERE company_id=co AND voucher_id=line.vid AND transaction_currency='USD' AND credit_amount-debit_amount=signed_total
         AND base_credit_amount-base_debit_amount=signed_total AND transaction_credit_amount-transaction_debit_amount=signed_total;
     IF NOT FOUND THEN RAISE EXCEPTION 'Adjustment balance changed'; END IF;
     PERFORM erp_voucher_balance_check(line.vid);
   ELSIF m.source_type='stock-transfer' THEN
     SELECT i.*,t.destination_location_id,v.voucher_date,v.id vid INTO STRICT line FROM stock_transfer_items i
       JOIN stock_transfer_vouchers t ON t.id=i.transfer_id JOIN vouchers v ON v.id=t.voucher_id
       WHERE t.id=m.source_id::integer AND v.company_id=co AND v.deleted_at IS NULL AND NOT v.optional
       AND coalesce(i.source_location_id,t.source_location_id)=loc AND i.stock_item_id=sid
       AND i.quantity=-m.quantity_delta FOR UPDATE OF i,v;
     PERFORM erp_assert_management_date_open(co,line.voucher_date::date);
     PERFORM erp_assert_accounting_date_open(co,line.voucher_date::date);
     target:=line.value_moved+share;
     IF target IS NULL OR target<0 OR line.total_amount<>line.value_moved
       THEN RAISE EXCEPTION 'Transfer amount mismatch'; END IF;
     UPDATE stock_transfer_items SET total_amount=target,value_moved=target,rate=round(target/quantity,2) WHERE id=line.id;
     UPDATE vouchers SET total_amount=total_amount+share WHERE id=line.vid AND company_id=co;
     UPDATE canonical_stock_movements SET unit_cost=round(target/quantity_delta,6)
       WHERE id=m.id+1 AND company_id=co AND stock_item_id=sid AND location_id=line.destination_location_id
         AND source_type=m.source_type AND source_id=m.source_id AND quantity_delta=-m.quantity_delta;
     IF NOT FOUND THEN RAISE EXCEPTION 'Unmatched transfer'; END IF;
     child:=ic_transport_stock_delta(co,sid,line.destination_location_id,m.id+1,share);
     sold:=sold+child;
   ELSE
     RAISE EXCEPTION 'Movement % needs separate cost reconciliation',m.id;
   END IF;
   UPDATE canonical_stock_movements SET unit_cost=round(target/(-m.quantity_delta),6)
     WHERE id=m.id AND company_id=co;
 END LOOP;
 IF remaining<>0 THEN
   UPDATE inventory SET total_value=total_value+remaining,average_rate=round((total_value+remaining)/quantity,7)
     WHERE company_id=co AND location_id=loc AND stock_item_id=sid AND quantity=qty AND quantity>0 AND total_value+remaining>=0;
   IF NOT FOUND THEN RAISE EXCEPTION 'Closing inventory mismatch'; END IF;
 END IF;
 RETURN sold;
END $$;

CREATE OR REPLACE FUNCTION public.ic_apply_transport_edit()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE co integer:=(NEW.payload->>'destinationCompanyId')::integer;
 vid integer:=(NEW.payload->>'voucherId')::integer; rid bigint:=(NEW.payload->>'receiptId')::bigint;
 new_fee numeric:=(NEW.payload->>'amount')::numeric; r record; i record; n integer;
 diff numeric; revised numeric; total numeric:=0; delta numeric; sold numeric:=0;
BEGIN
 IF co::text IS DISTINCT FROM current_setting('app.current_company_id',true)
   OR NEW.event_key IS DISTINCT FROM 'ic-transport-edit:'||txid_current()::text
   OR NEW.actor_user_id IS NULL OR new_fee IS NULL OR new_fee<=0 OR new_fee<>round(new_fee,2)
   OR new_fee::text IN ('NaN','Infinity') OR EXISTS(SELECT FROM gl_inventory_cutovers WHERE company_id=co)
 THEN RAISE EXCEPTION 'Invalid transport edit scope'; END IF;
 SELECT d.*,v.voucher_date as charge_day,c.amount previous,c.receipt_generation INTO STRICT r FROM intercompany_destination_receipts d
   JOIN intercompany_trades t ON t.id=d.trade_id AND t.state='active' AND t.destination_company_id=co
   JOIN intercompany_receipt_local_charge_vouchers first_charge ON first_charge.voucher_id=d.local_charge_voucher_id
     AND first_charge.trade_id=t.id AND first_charge.destination_company_id=co
   JOIN intercompany_receipt_local_charge_vouchers c ON c.trade_id=t.id AND c.destination_company_id=co
     AND c.receipt_generation=first_charge.receipt_generation AND c.kind='transport' AND c.voucher_id=vid
   JOIN vouchers v ON v.id=vid AND v.company_id=co AND v.source_module='INTERCOMPANY_CONTAINER'
     AND v.voucher_type='Payment' AND v.currency='USD' AND v.deleted_at IS NULL AND NOT v.optional
     AND v.total_amount=c.amount AND v.voucher_date::date=coalesce((
       SELECT CASE WHEN e.payload->>'state'='active' THEN (e.payload->>'postingDate')::date ELSE '-infinity'::date END
       FROM intercompany_audit_events e WHERE e.event_type='intercompany-linked-receipt-lifecycle'
         AND e.relationship_id=d.relationship_id AND e.source_company_id=t.source_company_id
         AND e.payload->>'receiptId'=d.id::text AND e.payload->>'tradeId'=t.id::text
         AND e.payload->>'destinationCompanyId'=co::text AND e.payload->>'originalPostingDate'=d.posting_date::text
         AND e.event_key='ic-linked-receipt-lifecycle:'||d.id||':'||(e.payload->>'version')
       ORDER BY (e.payload->>'version')::int DESC,e.id DESC LIMIT 1),d.posting_date) AND v.reversal_of_voucher_id IS NULL
   WHERE d.id=rid AND d.destination_company_id=co AND d.accounting_basis='historical-periodic'
     AND ic_linked_receipt_is_active(d.id) AND d.relationship_id=NEW.relationship_id
     AND t.source_company_id=NEW.source_company_id AND t.id::text=NEW.payload->>'tradeId'
     AND NOT EXISTS(SELECT FROM intercompany_container_payments p WHERE vid IN (p.destination_payment_voucher_id,
       p.source_receipt_voucher_id,p.destination_reversal_voucher_id,p.source_reversal_voucher_id))
     AND NOT EXISTS(SELECT FROM vouchers x WHERE x.reversal_of_voucher_id=vid AND x.deleted_at IS NULL)
   FOR UPDATE OF t,d,c,v;
 PERFORM erp_assert_management_date_open(co,r.posting_date);
 PERFORM erp_assert_accounting_date_open(co,r.posting_date);
 PERFORM erp_assert_management_date_open(co,r.charge_day);
 PERFORM erp_assert_accounting_date_open(co,r.charge_day);
 diff:=new_fee-r.previous;
 revised:=r.local_charge_total+diff;
 IF r.previous IS DISTINCT FROM (NEW.payload->>'previous')::numeric
   OR revised IS DISTINCT FROM (NEW.payload->>'localChargeTotal')::numeric
   OR (SELECT count(*) FROM voucher_entries WHERE voucher_id=vid)<>2
 THEN RAISE EXCEPTION 'Stale transport edit'; END IF;
 PERFORM set_config('app.transport_payment',vid::text,true);
 PERFORM set_config('app.transport_receipt',rid::text,true);
 UPDATE voucher_entries e SET debit_amount=sign(debit_amount)*new_fee,credit_amount=sign(credit_amount)*new_fee,
   base_debit_amount=sign(debit_amount)*new_fee,base_credit_amount=sign(credit_amount)*new_fee,
   transaction_debit_amount=sign(debit_amount)*new_fee,transaction_credit_amount=sign(credit_amount)*new_fee
   WHERE e.company_id=co AND e.voucher_id=vid AND e.transaction_currency='USD'
     AND e.base_debit_amount=e.debit_amount AND e.base_credit_amount=e.credit_amount
     AND e.transaction_debit_amount=e.debit_amount AND e.transaction_credit_amount=e.credit_amount
     AND ((e.debit_amount=r.previous AND e.credit_amount=0 AND e.ledger_account_id=(NEW.payload->>'expense')::integer)
       OR (e.credit_amount=r.previous AND e.debit_amount=0 AND e.ledger_account_id=(NEW.payload->>'agent')::integer));
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>2 THEN RAISE EXCEPTION 'Transport accounts or currency changed'; END IF;
 UPDATE vouchers SET total_amount=new_fee WHERE id=vid AND company_id=co;
 PERFORM erp_voucher_balance_check(vid);
 UPDATE intercompany_receipt_local_charge_vouchers SET amount=(NEW.payload->>'amount')::numeric WHERE voucher_id=vid;
 UPDATE intercompany_destination_receipts SET local_charge_total=revised WHERE id=rid;
 IF revised IS DISTINCT FROM (SELECT sum(c.amount) FROM intercompany_receipt_local_charge_vouchers c
    WHERE c.trade_id=r.trade_id AND c.destination_company_id=co AND c.receipt_generation=r.receipt_generation)
 THEN RAISE EXCEPTION 'Local charge mismatch'; END IF;
 FOR i IN SELECT it.*,x.value AS target FROM intercompany_destination_receipt_items it
   JOIN jsonb_to_recordset(NEW.payload->'receivedLines') x("stockItemId" int,quantity numeric,value numeric)
     ON x."stockItemId"=it.stock_item_id AND x.quantity=it.quantity
   WHERE it.receipt_id=rid ORDER BY it.stock_item_id FOR UPDATE OF it
 LOOP
   delta:=i.target-i.landed_value;
   IF i.target<0 OR i.value_moved<>i.landed_value THEN RAISE EXCEPTION 'Receipt valuation mismatch'; END IF;
   total:=total+i.target;
   UPDATE canonical_stock_movements SET unit_cost=round(i.target/i.quantity,6)
     WHERE company_id=co AND id=i.canonical_movement_id AND stock_item_id=i.stock_item_id AND location_id=r.location_id
       AND source_type='intercompany-destination-receipt' AND source_id=r.trade_id::text AND quantity_delta=i.quantity
       AND round(unit_cost*i.quantity,2)=i.landed_value;
   IF NOT FOUND THEN RAISE EXCEPTION 'Receipt movement changed'; END IF;
   UPDATE intercompany_destination_receipt_items SET landed_value=i.target,value_moved=i.target WHERE id=i.id;
   UPDATE inventory_value_movements SET value_delta=value_delta+delta WHERE company_id=co
     AND stock_item_id=i.stock_item_id AND location_id=r.location_id AND source_id=rid::text
     AND source_type IN ('intercompany-receipt-settlement','linked-periodic-original')
     AND quantity_delta=i.quantity AND value_delta=i.landed_value;
   IF EXISTS(SELECT FROM inventory_value_movements WHERE company_id=co AND stock_item_id=i.stock_item_id
      AND location_id=r.location_id AND source_id=rid::text AND source_type IN
      ('intercompany-receipt-settlement','linked-periodic-original') AND value_delta<>i.target)
   THEN RAISE EXCEPTION 'Unresolved shortage settlement'; END IF;
   UPDATE inventory_value_movements SET value_delta=sign(quantity_delta)*i.target WHERE company_id=co
     AND stock_item_id=i.stock_item_id AND location_id=r.location_id AND source_id=rid::text
     AND source_type='intercompany-periodic-stock-hold' AND abs(quantity_delta)=i.quantity AND value_delta=sign(quantity_delta)*i.landed_value;
   UPDATE canonical_stock_movements SET unit_cost=round(i.target/i.quantity,6) WHERE company_id=co
     AND stock_item_id=i.stock_item_id AND location_id=r.location_id AND source_id=rid::text
     AND source_type IN ('intercompany-periodic-stock-hold','intercompany-periodic-stock-hold-restore')
     AND abs(quantity_delta)=i.quantity AND round(unit_cost*i.quantity,2)=i.landed_value;
   IF delta<>0 THEN
     sold:=sold+ic_transport_stock_delta(co,i.stock_item_id,r.location_id,i.canonical_movement_id,delta);
   END IF;
 END LOOP;
 IF total IS DISTINCT FROM r.landed_cost+revised OR total IS DISTINCT FROM
    (SELECT sum(landed_value) FROM intercompany_destination_receipt_items WHERE receipt_id=rid)
 THEN RAISE EXCEPTION 'Updated offload does not balance'; END IF;
 PERFORM set_config('app.transport_payment','',true);
 PERFORM set_config('app.transport_receipt','',true);
 RETURN NEW;
END $$;
