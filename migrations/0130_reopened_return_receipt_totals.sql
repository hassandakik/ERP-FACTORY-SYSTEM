CREATE OR REPLACE FUNCTION public.ic_phase5_receipt_totals()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE receipt_id_to_check BIGINT; r RECORD; total NUMERIC(20,2);
BEGIN
  IF TG_TABLE_NAME='intercompany_destination_receipts' THEN
    receipt_id_to_check := NEW.id;
  ELSE
    receipt_id_to_check := NEW.receipt_id;
  END IF;
  SELECT landed_cost, local_charge_total, trade_id INTO r FROM intercompany_destination_receipts WHERE id=receipt_id_to_check;
  SELECT COALESCE(SUM(landed_value),0) INTO total
     FROM intercompany_destination_receipt_items WHERE receipt_id=receipt_id_to_check;
  IF r.landed_cost IS NULL OR r.landed_cost+r.local_charge_total<>total THEN
    RAISE EXCEPTION 'All received destination item values must equal confirmed linked GIT cost';
  END IF;
  -- Matching the total is insufficient: a missing zero-cost/free PO item
  -- would otherwise never enter destination stock, even though the GL balances.
  IF EXISTS (
    SELECT DISTINCT li.stock_item_id
    FROM intercompany_trades t
    JOIN po_line_items li ON li.po_id=t.destination_po_id
    WHERE t.id=r.trade_id AND NOT (
      li.quantity=0 AND li.line_total=0 AND EXISTS (
        SELECT 1 FROM public.intercompany_trade_revisions folded
        JOIN public.intercompany_trade_revisions credit ON credit.trade_id=folded.trade_id
          AND credit.id::text=folded.evidence->>'foldedPartialReturnId'
        CROSS JOIN LATERAL jsonb_array_elements(credit.evidence#>'{partialReturn,rows}') returned
        WHERE folded.trade_id=t.id AND folded.state='completed' AND folded.kind='line_edit'
          AND credit.kind='partial_return' AND credit.state='completed'
          AND returned->>'destinationLineId'=li.id::text
          AND NOT public.ic_linked_receipt_is_active((credit.evidence#>>'{partialReturn,receiptId}')::bigint)
      )
    )
    EXCEPT
    SELECT ri.stock_item_id FROM intercompany_destination_receipt_items ri
    WHERE ri.receipt_id=receipt_id_to_check
  ) THEN
    RAISE EXCEPTION 'Destination receipt items must cover all linked purchase stock items';
  END IF;
  RETURN NULL;
END $function$;
