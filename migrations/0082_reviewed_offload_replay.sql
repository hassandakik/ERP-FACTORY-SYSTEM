-- Data only. Input is bound to the reviewed SHA-256 by the migration runner.
-- No data is present on ordinary installs. All writes share the migration transaction.
DO $replay$
DECLARE
  batch jsonb; proofs jsonb; n integer; company integer; original_guard text;
  header record; before_rows jsonb; posted bigint;
  previous_scope text := coalesce(current_setting('app.current_company_id',true),'');
BEGIN
  IF to_regclass('pg_temp.reviewed_offload_input') IS NULL THEN RETURN; END IF;
  SELECT plan,proof INTO STRICT batch,proofs FROM pg_temp.reviewed_offload_input;
  LOCK TABLE intercompany_destination_receipt_items,intercompany_destination_receipts,
    canonical_stock_movements,inventory,sales_items,stock_transfer_items,stock_adjustment_items,
    inventory_negative_layers,inventory_value_movements,vouchers,voucher_entries IN SHARE ROW EXCLUSIVE MODE;
  CREATE TEMP TABLE fix_receipts ON COMMIT DROP AS SELECT
    (x->>0)::bigint AS co,
    (x->>1)::bigint AS rid,
    (x->>2)::bigint AS sid,
    (x->>3)::bigint AS loc,
    (x->>4)::bigint AS mid,
    (x->>5)::numeric AS qty,
    (x->>6)::numeric AS prev,
    (x->>7)::numeric AS target,
    (x->>8)::numeric AS bv,
    (x->>9)::numeric AS br,
    (x->>10)::numeric AS av,
    (x->>11)::numeric AS variance
    FROM jsonb_array_elements(batch->'receipts') x;
  CREATE TEMP TABLE fix_inventory ON COMMIT DROP AS SELECT
    (x->>0)::bigint AS co,
    (x->>1)::bigint AS sid,
    (x->>2)::bigint AS loc,
    (x->>3)::numeric AS qty,
    (x->>4)::numeric AS prev,
    (x->>5)::numeric AS target,
    (x->>6)::numeric AS delta,
    (x->>7)::numeric AS oldrate,
    (x->>8)::numeric AS newrate
    FROM jsonb_array_elements(batch->'inventory') x;
  CREATE TEMP TABLE fix_sales ON COMMIT DROP AS SELECT
    (x->>0)::bigint AS co,
    (x->>1)::bigint AS sid,
    (x->>2)::bigint AS loc,
    (x->>3)::bigint AS vid,
    (x->>4)::bigint AS line,
    (x->>5)::numeric AS qty,
    (x->>6)::numeric AS revenue,
    (x->>7)::numeric AS prev,
    (x->>8)::numeric AS target,
    (x->>9)::numeric AS profit,
    (x->>10)::numeric AS revised,
    (x->>11)::numeric AS moved,
    (x->>12)::numeric AS relief, (x->>13)::bigint AS mid
    FROM jsonb_array_elements(batch->'sales') x;
  CREATE TEMP TABLE fix_transfers ON COMMIT DROP AS SELECT
    (x->>0)::bigint AS co,
    (x->>1)::bigint AS sid,
    (x->>2)::bigint AS loc,
    (x->>3)::bigint AS dest,
    (x->>4)::bigint AS vid,
    (x->>5)::bigint AS line,
    (x->>6)::numeric AS qty,
    (x->>7)::numeric AS prev,
    (x->>8)::numeric AS target,
    (x->>9)::numeric AS amount,
    (x->>10)::bigint AS transfer, (x->>11)::bigint AS mid
    FROM jsonb_array_elements(batch->'transfers') x;
  CREATE TEMP TABLE fix_effects ON COMMIT DROP AS SELECT
    (x->>0)::bigint AS co,
    (x->>1)::bigint AS sid,
    (x->>2)::bigint AS loc,
    (x->>3)::text AS kind,
    (x->>4)::bigint AS ref,
    (x->>5)::numeric AS delta
    FROM jsonb_array_elements(batch->'effects') x;
  CREATE TEMP TABLE fix_short ON COMMIT DROP AS SELECT
    (x->>0)::bigint AS co,
    (x->>1)::bigint AS rid,
    (x->>2)::bigint AS sid,
    (x->>3)::bigint AS loc,
    (x->>4)::numeric AS prev,
    (x->>5)::numeric AS target
    FROM jsonb_array_elements(batch->'short') x;
  CREATE TEMP TABLE fix_ledger ON COMMIT DROP AS SELECT
    (x->>0)::bigint AS co,
    (x->>1)::bigint AS vid,
    (x->>2)::text AS kind,
    (x->>3)::numeric AS prev,
    (x->>4)::numeric AS target,
    (x->>5)::numeric AS oldline,
    (x->>6)::numeric AS newline
    FROM jsonb_array_elements(batch->'ledger') x;
  CREATE TEMP TABLE fix_adj ON COMMIT DROP AS SELECT
    (x->>0)::bigint AS aid,
    (x->>1)::bigint AS vid,
    (x->>2)::bigint AS loc,
    (x->>3)::bigint AS sid,
    (x->>4)::numeric AS qty,
    (x->>5)::numeric AS rate,
    (x->>6)::numeric AS amount,
    (x->>7)::numeric AS moved
    FROM jsonb_array_elements(batch->'adj') x;
  ALTER TABLE fix_receipts ADD PRIMARY KEY (rid,sid);
  ALTER TABLE fix_inventory ADD PRIMARY KEY (co,sid,loc);
  ALTER TABLE fix_sales ADD PRIMARY KEY (line);
  ALTER TABLE fix_transfers ADD PRIMARY KEY (line);
  IF (SELECT count(*) FROM fix_receipts)<>669 OR (SELECT count(*) FROM fix_sales)<>353
     OR (SELECT count(*) FROM fix_inventory)<>589 OR (SELECT count(*) FROM fix_transfers)<>125
     OR EXISTS (SELECT rid FROM fix_receipts GROUP BY rid HAVING sum(target-prev)<>0)
     OR EXISTS (SELECT FROM fix_sales WHERE target-prev<>relief-moved OR profit-revised<>target-prev)
     OR EXISTS (SELECT FROM fix_inventory WHERE target-prev<>delta OR
       (qty>0 AND round(qty*newrate,2)<>target))
     OR EXISTS (SELECT co,sid FROM (
       SELECT co,sid,target-prev AS d FROM fix_receipts UNION ALL
       SELECT co,sid,-delta FROM fix_inventory UNION ALL
       SELECT co,sid,moved-relief FROM fix_sales UNION ALL
       SELECT co,sid,-delta FROM fix_effects
     ) deltas GROUP BY co,sid HAVING sum(d)<>0)
     THEN RAISE EXCEPTION 'Replay fails item conservation'; END IF;

  -- The policy extension is visible only in this transaction. No trigger is
  -- disabled. Every proposed transition must match both reviewed images, and
  -- the existing PO, canonical movement and destination checks still run.
  SELECT pg_get_functiondef('public.ic_phase5_receipt_item_guard()'::regprocedure) INTO original_guard;
  IF encode(sha256(convert_to(original_guard,'UTF8')),'hex') IS DISTINCT FROM
    '4ed759de909f156d631c0d440fb883e9760c7dbc2af5b20dd1c2b1ef7a5b23e4' THEN
    RAISE EXCEPTION 'Unexpected receipt policy';
  END IF;
  EXECUTE replace(original_guard, 'IF TG_OP<>''INSERT'' THEN', $policy$
    IF TG_OP='UPDATE' THEN
      IF (to_jsonb(OLD)-'value_moved'-'landed_value') IS DISTINCT FROM
         (to_jsonb(NEW)-'value_moved'-'landed_value') OR NOT EXISTS (
        SELECT 1 FROM pg_temp.fix_receipts f
        WHERE f.rid=OLD.receipt_id AND f.sid=OLD.stock_item_id AND f.mid=OLD.canonical_movement_id
          AND f.qty=OLD.quantity AND f.prev=OLD.landed_value AND f.prev=OLD.value_moved
          AND f.target=NEW.landed_value AND f.target=NEW.value_moved
          AND f.co=current_setting('app.current_company_id')::int
      ) THEN RAISE EXCEPTION 'Unreviewed receipt transition'; END IF;
    ELSIF TG_OP<>'INSERT' THEN $policy$);

  FOR company IN SELECT DISTINCT co FROM fix_receipts ORDER BY co LOOP
    PERFORM set_config('app.current_company_id',company::text,true);
    SELECT count(*) INTO posted FROM vouchers WHERE company_id=company;
    PERFORM erp_assert_accounting_date_open(company,min(posting_date)) FROM intercompany_destination_receipts
      WHERE id IN (SELECT rid FROM fix_receipts WHERE co=company);
    PERFORM erp_assert_management_date_open(company,min(posting_date)) FROM intercompany_destination_receipts
      WHERE id IN (SELECT rid FROM fix_receipts WHERE co=company);
    IF EXISTS (SELECT FROM gl_inventory_cutovers WHERE company_id=company)
      OR EXISTS (SELECT FROM canonical_stock_movements m JOIN fix_inventory f ON
          f.co=m.company_id AND f.sid=m.stock_item_id AND f.loc=m.location_id
          WHERE f.co=company AND m.id>(batch->>'maxMove')::bigint)
      OR EXISTS (SELECT FROM fix_receipts f JOIN intercompany_destination_receipts r ON r.id=f.rid
        WHERE f.co=company AND (r.accounting_basis<>'historical-periodic' OR
          NOT ic_linked_receipt_is_active(r.id) OR r.destination_company_id<>company OR r.location_id<>f.loc))
      THEN RAISE EXCEPTION 'Stale offload scope'; END IF;

    -- Recompute pooled charges from the original PO, assigning residual cents
    -- by largest fractional remainder and ascending item id.
    WITH goods AS (
      SELECT r.id rid,p.stock_item_id sid,sum(p.quantity) qty,sum(p.line_total) base,
        (r.landed_cost+r.local_charge_total-o.items_total)*100 pool
      FROM intercompany_destination_receipts r JOIN intercompany_trades t ON t.id=r.trade_id
      JOIN purchase_orders o ON o.id=t.destination_po_id JOIN po_line_items p ON p.po_id=o.id
      WHERE r.id IN (SELECT rid FROM fix_receipts WHERE co=company) AND t.state='active'
        AND o.company_id=company AND o.discount=0 GROUP BY r.id,p.stock_item_id,o.items_total,r.landed_cost,r.local_charge_total
    ), parts AS (SELECT *,div(pool*qty,sum(qty) OVER (PARTITION BY rid)) whole,
        mod(pool*qty,sum(qty) OVER (PARTITION BY rid)) rem FROM goods),
    prices AS (SELECT *,base+(whole+CASE WHEN row_number() OVER (PARTITION BY rid ORDER BY rem DESC,sid)
      <=pool-sum(whole) OVER (PARTITION BY rid) THEN 1 ELSE 0 END)/100 AS amount FROM parts)
    SELECT count(*) INTO n FROM prices JOIN fix_receipts f USING(rid,sid,qty)
      WHERE f.co=company AND prices.amount=f.target;
    IF n<>(SELECT count(*) FROM fix_receipts WHERE co=company) THEN RAISE EXCEPTION 'PO allocation changed'; END IF;

    -- Capture the exact prior rows for the authorized replay. Neither the original
    -- events nor historical audit rows are edited.
    SELECT jsonb_build_object(
      'receipt',(SELECT jsonb_agg(i) FROM intercompany_destination_receipt_items i JOIN fix_receipts f
        ON i.receipt_id=f.rid AND i.stock_item_id=f.sid WHERE f.co=company),
      'inventory',(SELECT jsonb_agg(i) FROM inventory i JOIN fix_inventory f ON i.stock_item_id=f.sid
        AND i.location_id=f.loc AND i.company_id=f.co WHERE f.co=company),
      'negative',(SELECT jsonb_agg(i) FROM inventory_negative_layers i JOIN fix_inventory f ON i.stock_item_id=f.sid
        AND i.location_id=f.loc AND i.company_id=f.co WHERE f.co=company),
      'sales',(SELECT jsonb_agg(i) FROM sales_items i JOIN fix_sales f ON i.id=f.line WHERE f.co=company),
      'transfers',(SELECT jsonb_agg(i) FROM stock_transfer_items i JOIN fix_transfers f ON i.id=f.line WHERE f.co=company),
      'adjustments',(SELECT jsonb_agg(i) FROM stock_adjustment_items i JOIN fix_effects f ON i.stock_item_id=f.sid
        JOIN stock_adjustment_vouchers a ON a.id=i.adjustment_id AND a.voucher_id=f.ref WHERE f.co=company AND f.kind='Adjustment'),
      'movementRates',(SELECT jsonb_agg(jsonb_build_array(m.id,m.unit_cost)) FROM canonical_stock_movements m
        JOIN fix_inventory f ON m.company_id=f.co AND m.stock_item_id=f.sid AND m.location_id=f.loc
        WHERE f.co=company AND m.id>=(SELECT min(mid) FROM fix_receipts)),
      'datedValues',(SELECT jsonb_agg(jsonb_build_array(m.id,m.value_delta)) FROM inventory_value_movements m
        JOIN fix_inventory f ON m.company_id=f.co AND m.stock_item_id=f.sid AND m.location_id=f.loc
        WHERE f.co=company AND m.source_type IN ('intercompany-receipt-settlement','linked-periodic-original','intercompany-periodic-stock-hold')),
      'entries',(SELECT jsonb_agg(i) FROM voucher_entries i JOIN fix_ledger f ON i.voucher_id=f.vid WHERE f.co=company),
      'headers',(SELECT jsonb_agg(jsonb_build_array(id,total_amount)) FROM vouchers WHERE company_id=company
        AND id IN (SELECT vid FROM fix_ledger UNION SELECT vid FROM fix_transfers))
    ) INTO before_rows;
    FOR header IN SELECT DISTINCT v.voucher_date FROM vouchers v WHERE v.company_id=company AND
      v.id IN (SELECT vid FROM fix_sales UNION SELECT vid FROM fix_transfers UNION SELECT vid FROM fix_ledger)
    LOOP
      PERFORM erp_assert_management_date_open(company,header.voucher_date::date);
      PERFORM erp_assert_accounting_date_open(company,header.voucher_date::date);
    END LOOP;

    UPDATE canonical_stock_movements m SET unit_cost=round(f.target/f.qty,6)
      FROM fix_receipts f WHERE f.co=company AND m.company_id=f.co AND m.id=f.mid AND m.location_id=f.loc
        AND m.stock_item_id=f.sid AND m.quantity_delta=f.qty AND round(m.unit_cost*f.qty,2)=f.prev;
    GET DIAGNOSTICS n=ROW_COUNT;
    IF n<>(SELECT count(*) FROM fix_receipts WHERE co=company) THEN RAISE EXCEPTION 'Receipt movement drift'; END IF;
    UPDATE intercompany_destination_receipt_items i SET landed_value=f.target,value_moved=f.target
      FROM fix_receipts f WHERE f.co=company AND i.receipt_id=f.rid AND i.stock_item_id=f.sid;
    GET DIAGNOSTICS n=ROW_COUNT;
    IF n<>(SELECT count(*) FROM fix_receipts WHERE co=company) THEN RAISE EXCEPTION 'Receipt item drift'; END IF;

    UPDATE inventory_value_movements i SET value_delta=sign(i.quantity_delta)*(f.target-f.variance)
      FROM fix_receipts f WHERE f.co=company AND i.company_id=f.co AND i.location_id=f.loc
        AND i.stock_item_id=f.sid AND i.source_id=f.rid::text AND abs(i.quantity_delta)=f.qty
        AND i.source_type IN ('intercompany-receipt-settlement','intercompany-periodic-stock-hold','linked-periodic-original');
    UPDATE canonical_stock_movements m SET unit_cost=round((f.target-f.variance)/f.qty,6)
      FROM fix_receipts f WHERE f.co=company AND m.company_id=f.co AND m.location_id=f.loc
        AND m.stock_item_id=f.sid AND m.source_id=f.rid::text AND abs(m.quantity_delta)=f.qty
        AND m.source_type IN ('intercompany-periodic-stock-hold','intercompany-periodic-stock-hold-restore');
    UPDATE inventory_value_movements i SET value_delta=f.target FROM fix_short f WHERE
      f.co=company AND i.company_id=f.co AND i.location_id=f.loc AND i.stock_item_id=f.sid
      AND i.source_id=f.rid::text AND i.source_type='intercompany-receipt-settlement' AND i.value_delta=f.prev;
    GET DIAGNOSTICS n=ROW_COUNT;
    IF n<>(SELECT count(*) FROM fix_short WHERE co=company) THEN RAISE EXCEPTION 'Settlement drift'; END IF;

    UPDATE sales_items s SET total_cost=f.target,cost_price=round(f.target/f.qty,2),profit=f.revised,value_moved=f.relief
      FROM fix_sales f JOIN vouchers v ON v.id=f.vid AND v.company_id=f.co AND v.location_id=f.loc
      WHERE f.co=company AND v.deleted_at IS NULL AND NOT v.optional AND s.id=f.line AND s.voucher_id=v.id
        AND s.stock_item_id=f.sid AND s.quantity=f.qty AND s.total_sales=f.revenue AND s.profit=f.profit
        AND s.total_cost=f.prev AND s.value_moved=f.moved;
    GET DIAGNOSTICS n=ROW_COUNT;
    IF n<>(SELECT count(*) FROM fix_sales WHERE co=company) THEN RAISE EXCEPTION 'Sale drift'; END IF;
    UPDATE canonical_stock_movements m SET unit_cost=round(f.relief/f.qty,6) FROM fix_sales f
      WHERE f.co=company AND m.id=f.mid AND m.company_id=f.co AND m.stock_item_id=f.sid AND m.location_id=f.loc
        AND m.quantity_delta=-f.qty AND m.source_type='pos-sale' AND m.source_id=f.vid::text;
    GET DIAGNOSTICS n=ROW_COUNT;
    IF n<>(SELECT count(*) FROM fix_sales WHERE co=company) THEN RAISE EXCEPTION 'Sale movement drift'; END IF;

    UPDATE stock_transfer_items i SET rate=round(f.target/f.qty,2),total_amount=f.target,value_moved=f.target
      FROM fix_transfers f JOIN stock_transfer_vouchers t ON t.id=f.transfer AND t.voucher_id=f.vid
      JOIN vouchers v ON v.id=t.voucher_id AND v.company_id=f.co
      WHERE f.co=company AND i.id=f.line AND i.transfer_id=t.id AND v.deleted_at IS NULL AND NOT v.optional
        AND i.stock_item_id=f.sid AND coalesce(i.source_location_id,t.source_location_id)=f.loc
        AND t.destination_location_id=f.dest AND i.quantity=f.qty AND i.total_amount=f.amount AND i.value_moved=f.prev;
    GET DIAGNOSTICS n=ROW_COUNT;
    IF n<>(SELECT count(*) FROM fix_transfers WHERE co=company) THEN RAISE EXCEPTION 'Transfer drift'; END IF;
    UPDATE canonical_stock_movements m SET unit_cost=round(f.target/f.qty,6) FROM fix_transfers f
      WHERE f.co=company AND m.company_id=f.co AND m.stock_item_id=f.sid AND m.source_type='stock-transfer'
        AND m.source_id=f.transfer::text AND ((m.id=f.mid AND m.location_id=f.loc AND m.quantity_delta=-f.qty)
          OR (m.id=f.mid+1 AND m.location_id=f.dest AND m.quantity_delta=f.qty));
    GET DIAGNOSTICS n=ROW_COUNT;
    IF n<>2*(SELECT count(*) FROM fix_transfers WHERE co=company) THEN RAISE EXCEPTION 'Transfer movement drift'; END IF;
    UPDATE vouchers v SET total_amount=(SELECT sum(i.total_amount) FROM stock_transfer_items i
      JOIN stock_transfer_vouchers t ON t.id=i.transfer_id WHERE t.voucher_id=v.id)
      WHERE v.company_id=company AND v.id IN (SELECT vid FROM fix_transfers WHERE co=company);

    UPDATE inventory i SET average_rate=f.newrate,total_value=f.target FROM fix_inventory f
      WHERE f.co=company AND i.company_id=f.co AND i.location_id=f.loc AND i.stock_item_id=f.sid
        AND i.quantity=f.qty AND i.total_value=f.prev AND i.average_rate=f.oldrate;
    GET DIAGNOSTICS n=ROW_COUNT;
    IF n<>(SELECT count(*) FROM fix_inventory WHERE co=company) THEN RAISE EXCEPTION 'Closing stock drift'; END IF;
    UPDATE inventory_negative_layers i SET provisional_rate=round(f.newrate,4) FROM fix_inventory f
      WHERE f.co=company AND i.company_id=f.co AND i.location_id=f.loc AND i.stock_item_id=f.sid
        AND f.qty<0 AND i.qty=-f.qty AND i.provisional_rate=round(f.oldrate,4);
    GET DIAGNOSTICS n=ROW_COUNT;
    IF n<>(SELECT count(*) FROM fix_inventory WHERE co=company AND qty<0) THEN RAISE EXCEPTION 'Shortage drift'; END IF;

    UPDATE stock_adjustment_items i SET value_moved=f.moved+e.delta,total_amount=f.amount+e.delta,
      rate=round((f.moved+e.delta)/abs(f.qty),2)
      FROM fix_adj f JOIN fix_effects e ON e.ref=f.vid AND e.sid=f.sid AND e.loc=f.loc
      JOIN stock_adjustment_vouchers t ON t.id=f.aid AND t.voucher_id=f.vid
      WHERE e.co=company AND e.kind='Adjustment' AND i.adjustment_id=t.id AND i.stock_item_id=f.sid
        AND i.quantity=f.qty AND i.value_moved=f.moved AND i.total_amount=f.amount;
    GET DIAGNOSTICS n=ROW_COUNT;
    IF n<>(SELECT count(*) FROM fix_effects WHERE co=company AND kind='Adjustment') THEN RAISE EXCEPTION 'Adjustment drift'; END IF;
    UPDATE canonical_stock_movements m SET unit_cost=round((f.moved+e.delta)/abs(f.qty),6)
      FROM fix_adj f JOIN fix_effects e ON e.ref=f.vid AND e.sid=f.sid AND e.loc=f.loc
      WHERE e.co=company AND e.kind='Adjustment' AND m.source_type='stock-adjustment' AND m.company_id=e.co
        AND m.location_id=f.loc AND m.stock_item_id=f.sid AND m.source_id=f.aid::text AND m.quantity_delta=f.qty;
    GET DIAGNOSTICS n=ROW_COUNT;
    IF n<>(SELECT count(*) FROM fix_effects WHERE co=company AND kind='Adjustment') THEN RAISE EXCEPTION 'Adjustment movement drift'; END IF;

    FOR header IN SELECT * FROM fix_ledger WHERE co=company LOOP
      UPDATE vouchers SET total_amount=header.target WHERE id=header.vid AND company_id=company AND total_amount=header.prev
        AND currency='USD' AND voucher_type=header.kind AND deleted_at IS NULL AND NOT optional;
      IF NOT FOUND THEN RAISE EXCEPTION 'Voucher drift'; END IF;
      UPDATE voucher_entries SET debit_amount=sign(debit_amount)*header.newline,credit_amount=sign(credit_amount)*header.newline,
        base_debit_amount=sign(debit_amount)*header.newline,base_credit_amount=sign(credit_amount)*header.newline,
        transaction_debit_amount=sign(debit_amount)*header.newline,transaction_credit_amount=sign(credit_amount)*header.newline
        WHERE company_id=company AND voucher_id=header.vid AND transaction_currency='USD'
          AND debit_amount+credit_amount=header.oldline AND base_credit_amount=credit_amount AND base_debit_amount=debit_amount;
      GET DIAGNOSTICS n=ROW_COUNT;
      IF n<>(CASE WHEN header.kind='Journal' THEN 2 ELSE 1 END)
         OR n<>(SELECT count(*) FROM voucher_entries WHERE voucher_id=header.vid)
         THEN RAISE EXCEPTION 'Voucher line drift'; END IF;
      PERFORM erp_voucher_balance_check(header.vid::int);
    END LOOP;
    IF posted<>(SELECT count(*) FROM vouchers WHERE company_id=company) THEN RAISE EXCEPTION 'Voucher count changed'; END IF;

    IF EXISTS (SELECT FROM fix_sales f JOIN sales_items s ON s.id=f.line WHERE f.co=company
        AND (s.total_cost<>f.target OR s.profit<>f.revised OR s.value_moved<>f.relief))
      OR EXISTS (SELECT FROM fix_inventory f JOIN inventory i ON i.company_id=f.co AND i.location_id=f.loc AND i.stock_item_id=f.sid
        WHERE f.co=company AND (i.total_value<>f.target OR i.average_rate<>f.newrate OR i.quantity<>f.qty))
      THEN RAISE EXCEPTION 'Post-write balance check failed'; END IF;
    INSERT INTO intercompany_audit_events(event_key,relationship_id,source_company_id,event_type,source_reference,payload)
      SELECT 'ic-original-cost-replay:'||r.id,t.relationship_id,t.source_company_id,
        'intercompany-original-cost-replay',r.id::text,jsonb_build_object(
        'receiptId',r.id,'destinationCompanyId',company,'tradeId',r.trade_id,
        'stockEvidence',proofs->(r.id::text),'allocation','per-bale-v1',
        'originalEvent', 'ic-destination-stock-received:'||r.id,
        'reason','Reviewed redistribution of existing charges by quantity on original documents',
        'before',CASE WHEN r.id=(SELECT min(rid) FROM fix_receipts WHERE co=company) THEN before_rows END)
      FROM intercompany_destination_receipts r JOIN intercompany_trades t ON t.id=r.trade_id
      WHERE r.id IN (SELECT rid FROM fix_receipts WHERE co=company);
    SET CONSTRAINTS ALL IMMEDIATE;
    SET CONSTRAINTS ALL DEFERRED;
  END LOOP;
  EXECUTE original_guard;
  PERFORM set_config('app.current_company_id',previous_scope,true);
END
$replay$;
