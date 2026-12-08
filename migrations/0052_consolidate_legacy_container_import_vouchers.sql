-- Consolidate legacy intercompany container imports into ONE source Purchase voucher.
--
-- Legacy imports posted, in the source company:
--   * one Purchase per original supplier PO   Dr Purchases     / Cr external supplier
--   * one Sales  "At-cost container resale"   Dr IC receivable / Cr internal sales
--   * one Journal "At-cost goods transferred" Dr COGS / Cr Purchases (+ technical netting)
--   * optionally a later technical-netting Journal (ic-technical-profit-normalized)
-- Together they net to exactly:  Dr IC receivable / Cr external supplier.
--
-- Current imports post that single Purchase voucher directly. This migration
-- rewrites each active legacy import to the same shape:
--   * the FIRST original Purchase voucher is kept (number, date, PO link);
--   * its Purchases debit lines are removed, the receivable debit line of the
--     Sales voucher is moved into it, and supplier credit lines of any other
--     original Purchase vouchers are moved into it (no amounts change);
--   * other source POs of the trade are repointed to the kept voucher;
--   * the Sales, Journal, netting and extra Purchase vouchers are deleted.
-- Supplier and receivable balances are unchanged; internal Sales/COGS/Purchases
-- lines that netted to zero disappear.
--
-- Each container runs in its own subtransaction. Anything unexpected (wrong
-- shape, amounts that do not reconcile, closed period, historical/cutover
-- protection, a voucher referenced by other records, unbalanced result) skips
-- THAT container only and records why; it never fails the deploy.
-- Every outcome is written to intercompany_audit_events.

SELECT set_config('app.company_scope_maintenance', 'on', true);

-- Only the three "legacy intercompany" guards that forbid this coordinated
-- rewrite are lifted, and only inside this migration's transaction. Closed
-- period, historical/cutover, payment, Phase 5, supplier-alias, balance and
-- row-audit triggers all stay enabled and act as skip conditions.
ALTER TABLE public.vouchers DISABLE TRIGGER intercompany_legacy_voucher_guard;
ALTER TABLE public.voucher_entries DISABLE TRIGGER intercompany_legacy_voucher_entry_guard;
ALTER TABLE public.purchase_orders DISABLE TRIGGER intercompany_legacy_po_guard;

DO $consolidate$
DECLARE
  a RECORD;
  sale_id integer;
  cost_id integer;
  netting_id integer;
  supplier_ids integer[];
  keep_id integer;
  extra_ids integer[];
  removed_ids integer[];
  all_ids integer[];
  ar_entry_id integer;
  ar_amount numeric;
  ar_count integer;
  supplier_total numeric;
  purchase_total numeric;
  bad_lines integer;
  narration text;
  converted integer := 0;
  skipped integer := 0;
BEGIN
  FOR a IN
    SELECT ev.payload, ev.relationship_id, t.id AS trade_id, t.source_company_id, t.destination_company_id,
           c.container_number, s.code AS supplier_code, s.legal_name AS supplier_name, d.name AS destination_name
      FROM public.intercompany_audit_events ev
      JOIN public.intercompany_trades t ON t.id::text = split_part(ev.event_key, ':', 3)
      JOIN public.containers c ON c.id = t.physical_container_id
      LEFT JOIN public.suppliers s ON s.id = c.supplier_id
      LEFT JOIN public.companies d ON d.id = t.destination_company_id
     WHERE ev.event_type = 'container-import-confirmed'
       AND ev.event_key LIKE 'ic-container-import:%'
       AND t.state = 'active'
       AND ev.payload ? 'sourceSaleVoucherId'
       AND ev.payload ? 'sourceCostVoucherId'
       AND (ev.payload->>'physicalContainerId')::integer = t.physical_container_id
       AND NOT EXISTS (SELECT 1 FROM public.intercompany_audit_events x
                        WHERE x.event_key = 'ic-container-import-consolidated:' || t.id)
     ORDER BY t.id
  LOOP
    BEGIN
      sale_id := (a.payload->>'sourceSaleVoucherId')::integer;
      cost_id := (a.payload->>'sourceCostVoucherId')::integer;
      supplier_ids := ARRAY(SELECT v::integer FROM jsonb_array_elements_text(a.payload->'originalSupplierVoucherIds') v);
      IF sale_id IS NULL OR cost_id IS NULL OR cardinality(supplier_ids) < 1 THEN
        RAISE EXCEPTION 'import evidence incomplete';
      END IF;
      keep_id := supplier_ids[1];
      extra_ids := supplier_ids[2:];
      SELECT (n.payload->>'voucherId')::integer INTO netting_id
        FROM public.intercompany_audit_events n
       WHERE n.event_key = 'ic-technical-profit-normalized:' || a.trade_id;
      removed_ids := ARRAY[sale_id, cost_id] || extra_ids || CASE WHEN netting_id IS NULL THEN ARRAY[]::integer[] ELSE ARRAY[netting_id] END;
      all_ids := ARRAY[keep_id] || removed_ids;
      IF (SELECT count(DISTINCT x) FROM unnest(all_ids) x) <> cardinality(all_ids) THEN
        RAISE EXCEPTION 'duplicate voucher evidence';
      END IF;

      -- Lock and verify every voucher: live, source company, expected type, not reversed/reversal.
      PERFORM 1 FROM public.vouchers WHERE id = ANY(all_ids) FOR UPDATE;
      IF (SELECT count(*) FROM public.vouchers v
           WHERE v.id = ANY(all_ids) AND v.deleted_at IS NULL AND v.company_id = a.source_company_id
             AND v.reversal_of_voucher_id IS NULL
             AND v.voucher_type = CASE WHEN v.id = sale_id THEN 'Sales'
                                       WHEN v.id = cost_id OR v.id = netting_id THEN 'Journal'
                                       ELSE 'Purchase' END) <> cardinality(all_ids) THEN
        RAISE EXCEPTION 'vouchers missing, deleted, reversed or of unexpected type';
      END IF;
      IF EXISTS (SELECT 1 FROM public.vouchers r WHERE r.reversal_of_voucher_id = ANY(all_ids)) THEN
        RAISE EXCEPTION 'a voucher has been reversed';
      END IF;
      -- Never cascade or null out other records that point at a removed voucher.
      IF EXISTS (SELECT 1 FROM public.credit_note_items x WHERE x.voucher_id = ANY(removed_ids))
         OR EXISTS (SELECT 1 FROM public.sales_items x WHERE x.voucher_id = ANY(removed_ids))
         OR EXISTS (SELECT 1 FROM public.stock_adjustment_vouchers x WHERE x.voucher_id = ANY(removed_ids))
         OR EXISTS (SELECT 1 FROM public.factory_offload_additional_charges x WHERE x.voucher_id = ANY(removed_ids))
         OR EXISTS (SELECT 1 FROM public.factory_fx_agent_wallet_operations x WHERE x.voucher_id = ANY(removed_ids))
         OR EXISTS (SELECT 1 FROM public.recurring_journals x WHERE x.last_generated_voucher_id = ANY(removed_ids))
         OR EXISTS (SELECT 1 FROM public.purchase_orders x WHERE x.voucher_id = ANY(ARRAY[sale_id, cost_id]))
      THEN
        RAISE EXCEPTION 'a removed voucher is referenced by other records';
      END IF;

      -- Receivable: the single debit line of the Sales voucher.
      SELECT count(*), min(e.id), sum(e.debit_amount) INTO ar_count, ar_entry_id, ar_amount
        FROM public.voucher_entries e
       WHERE e.voucher_id = sale_id AND COALESCE(e.debit_amount, 0) > 0;
      IF ar_count <> 1 OR ar_amount IS NULL OR ar_amount <= 0 THEN
        RAISE EXCEPTION 'sale voucher receivable line not found';
      END IF;
      -- Original Purchase vouchers must be exactly: Dr ledger (purchases) / Cr external supplier.
      SELECT count(*) INTO bad_lines FROM public.voucher_entries e
       WHERE e.voucher_id = ANY(supplier_ids)
         AND NOT (
           (e.supplier_id IS NOT NULL AND COALESCE(e.credit_amount, 0) > 0 AND COALESCE(e.debit_amount, 0) = 0)
           OR (e.supplier_id IS NULL AND e.ledger_account_id IS NOT NULL AND e.bank_account_id IS NULL
               AND e.customer_id IS NULL AND e.employee_id IS NULL
               AND COALESCE(e.debit_amount, 0) > 0 AND COALESCE(e.credit_amount, 0) = 0));
      IF bad_lines <> 0 THEN
        RAISE EXCEPTION 'original purchase voucher has unexpected lines';
      END IF;
      SELECT COALESCE(sum(e.credit_amount) FILTER (WHERE e.supplier_id IS NOT NULL), 0),
             COALESCE(sum(e.debit_amount) FILTER (WHERE e.supplier_id IS NULL), 0)
        INTO supplier_total, purchase_total
        FROM public.voucher_entries e WHERE e.voucher_id = ANY(supplier_ids);
      IF supplier_total <> ar_amount OR purchase_total <> ar_amount THEN
        RAISE EXCEPTION 'supplier %, purchases % and receivable % do not reconcile', supplier_total, purchase_total, ar_amount;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.voucher_entries e WHERE e.voucher_id = keep_id AND e.supplier_id IS NOT NULL) THEN
        RAISE EXCEPTION 'kept voucher has no supplier line';
      END IF;

      narration := array_to_string(ARRAY(
        SELECT p FROM unnest(ARRAY[btrim(a.container_number), btrim(COALESCE(NULLIF(btrim(a.supplier_code), ''), a.supplier_name)),
                                   btrim(COALESCE(a.destination_name, a.destination_company_id::text))]) p
         WHERE COALESCE(p, '') <> ''), ' - ');

      -- Rewrite (amounts are moved, never recomputed).
      DELETE FROM public.voucher_entries e WHERE e.voucher_id = ANY(supplier_ids) AND e.supplier_id IS NULL;
      UPDATE public.voucher_entries SET voucher_id = keep_id WHERE voucher_id = ANY(extra_ids);
      UPDATE public.voucher_entries
         SET voucher_id = keep_id, narration = 'Intercompany receivable at full confirmed cost'
       WHERE id = ar_entry_id;
      UPDATE public.vouchers SET description = narration, total_amount = ar_amount WHERE id = keep_id;
      UPDATE public.purchase_orders SET voucher_id = keep_id
       WHERE company_id = a.source_company_id AND voucher_id = ANY(extra_ids);
      DELETE FROM public.accounting_posting_requests WHERE voucher_id = ANY(removed_ids);
      DELETE FROM public.vouchers WHERE id = ANY(removed_ids);

      -- Result must be exactly Dr receivable / Cr supplier(s), balanced.
      IF (SELECT COALESCE(sum(debit_amount), 0) - COALESCE(sum(credit_amount), 0)
            FROM public.voucher_entries WHERE voucher_id = keep_id) <> 0 THEN
        RAISE EXCEPTION 'consolidated voucher is not balanced';
      END IF;
      -- Fire the deferred balance/integrity checks now, inside this container's subtransaction.
      SET CONSTRAINTS ALL IMMEDIATE;
      SET CONSTRAINTS ALL DEFERRED;

      INSERT INTO public.intercompany_audit_events
        (event_key, relationship_id, source_company_id, actor_user_id, event_type, source_reference, payload)
      VALUES (
        'ic-container-import-consolidated:' || a.trade_id, a.relationship_id, a.source_company_id, NULL,
        'container-import-vouchers-consolidated', a.container_number,
        jsonb_build_object(
          'tradeId', a.trade_id,
          'sourcePurchaseVoucherId', keep_id,
          'originalSupplierVoucherIds', jsonb_build_array(keep_id),
          'removedVoucherIds', to_jsonb(removed_ids),
          'removedSourceSaleVoucherId', sale_id,
          'removedSourceCostVoucherId', cost_id,
          'removedNettingVoucherId', netting_id,
          'amount', ar_amount,
          'narration', narration,
          'migration', '0052_consolidate_legacy_container_import_vouchers'));
      converted := converted + 1;
    EXCEPTION WHEN OTHERS THEN
      skipped := skipped + 1;
      INSERT INTO public.intercompany_audit_events
        (event_key, relationship_id, source_company_id, actor_user_id, event_type, source_reference, payload)
      VALUES (
        'ic-container-import-consolidation-skipped:' || a.trade_id, a.relationship_id, a.source_company_id, NULL,
        'container-import-vouchers-consolidation-skipped', a.container_number,
        jsonb_build_object('tradeId', a.trade_id, 'reason', left(SQLERRM, 500),
                           'migration', '0052_consolidate_legacy_container_import_vouchers'))
      ON CONFLICT DO NOTHING;
    END;
  END LOOP;
  RAISE NOTICE 'legacy container import consolidation: % converted, % skipped', converted, skipped;
END
$consolidate$;

ALTER TABLE public.vouchers ENABLE TRIGGER intercompany_legacy_voucher_guard;
ALTER TABLE public.voucher_entries ENABLE TRIGGER intercompany_legacy_voucher_entry_guard;
ALTER TABLE public.purchase_orders ENABLE TRIGGER intercompany_legacy_po_guard;
