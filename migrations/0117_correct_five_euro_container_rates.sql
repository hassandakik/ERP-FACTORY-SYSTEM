-- Five euro containers of company 12 were costed at 1 euro = 1 dollar when they
-- were offloaded, and their supplier vouchers at 1.18. The owner approved 1.12
-- for all five. Euro amounts and quantities do not change. If the records are
-- not exactly as approved, nothing is changed.
DO $repair$
DECLARE
  co constant integer := 12;
  fx constant numeric := 1.12;
  box record;
  ev record;
  goods numeric;
  extras numeric;
  usd numeric;
  receipt_usd numeric;
  pool_kg numeric;
  pool_value numeric;
  part numeric;
  changed integer;
  found integer := 0;
  added numeric := 0;
  used numeric := 0;
  stock_value numeric := 0;
BEGIN
  PERFORM set_config('app.current_company_id', co::text, true);
  PERFORM set_config('app.current_actor', 'migration-0117', true);
  IF NOT EXISTS (SELECT 1 FROM public.factory_containers WHERE id = 124 AND company_id = co) THEN RETURN; END IF;

  -- Serialize with offloads and mix batches of both suppliers.
  PERFORM 1 FROM public.factory_suppliers WHERE company_id = co AND id IN (41, 46) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM public.factory_containers WHERE company_id = co AND id IN (124, 133, 137, 166, 167) ORDER BY id FOR UPDATE;

  SELECT count(*) INTO found
      FROM (VALUES (124, 'FFAU4505143', 41, 128, 0.516435, 8962, 7588.80),
                   (133, 'TRHU4484730', 41, 141, 0.521030, 9378, 7743.60),
                   (137, 'CMAU9360487', 46, 243, 0.604968, 9594, 7238.00),
                   (166, 'CMAU8679130', 41, 244, 0.514911, 10567, 7574.40),
                   (167, 'BMOU5660312', 41, 245, 0.516747, 10705, 7545.60))
           AS a(id, number, supplier_id, stock_id, cost_now, voucher_id, goods_eur)
      JOIN public.factory_containers k ON k.id = a.id AND k.company_id = co AND k.container_number = a.number
       AND k.supplier_id = a.supplier_id AND k.currency_code = 'EUR' AND k.freight_currency_code = 'EUR'
       AND k.fx_rate_to_usd_offload = 1 AND k.rate_per_kg_usd = a.cost_now AND k.deleted_at IS NULL
       AND k.final_payable_amount = k.final_payable_amount_usd AND k.duty_status = 'NONE'
       AND coalesce(k.other_charges, 0) = 0 AND k.rate_per_kg * k.total_kg = a.goods_eur
      JOIN public.factory_raw_stock s ON s.id = a.stock_id AND s.container_id = k.id AND s.company_id = co
       AND s.deleted_at IS NULL AND s.received_kg = k.actual_received_kg AND s.cost_per_kg = a.cost_now
      JOIN public.vouchers v ON v.id = a.voucher_id AND v.company_id = co AND v.currency = 'EUR'
       AND v.total_amount = a.goods_eur AND v.deleted_at IS NULL AND NOT v.optional
       AND v.voucher_number LIKE 'FACTORY-IMPORT-' || a.id || '-%'
     WHERE (SELECT count(*) = 2 AND bool_and(e.transaction_currency = 'EUR' AND e.historical_exchange_rate = 1.18)
                   AND sum(e.transaction_debit_amount) = a.goods_eur AND sum(e.transaction_credit_amount) = a.goods_eur
                   AND count(*) FILTER (WHERE e.factory_supplier_id = a.supplier_id AND e.credit_amount > 0) = 1
              FROM public.voucher_entries e WHERE e.voucher_id = v.id);
  IF found <> 5 THEN
    RAISE EXCEPTION USING ERRCODE = 'ECR12', MESSAGE = format('%s of 5 containers are as approved', found);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.vouchers v WHERE v.id = 12431 AND v.company_id = co AND v.currency = 'USD'
      AND v.total_amount = 3988.40 AND v.deleted_at IS NULL AND NOT v.optional
      AND v.voucher_number LIKE 'FACTORY-FREIGHT-137-%'
      AND (SELECT count(*) = 2 AND sum(e.debit_amount) = 3988.40 AND sum(e.credit_amount) = 3988.40
                  AND bool_and(e.transaction_currency = 'USD')
             FROM public.voucher_entries e WHERE e.voucher_id = v.id)
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'ECR12', MESSAGE = 'the freight voucher is not as approved';
  END IF;

  -- The purchase history must explain the stock on hand, or the added cost
  -- cannot be shared between finished batches and remaining stock.
  FOR box IN SELECT unnest(ARRAY[41, 46]) AS supplier_id LOOP
    IF (SELECT coalesce(sum(s.used_kg), 0) FROM public.factory_raw_stock s
          JOIN public.factory_containers k ON k.id = s.container_id
         WHERE s.company_id = co AND k.supplier_id = box.supplier_id AND s.deleted_at IS NULL AND k.deleted_at IS NULL)
       IS DISTINCT FROM
       (SELECT coalesce(sum(m.weight_kg), 0) FROM public.factory_mix_batch_sources m
          JOIN public.factory_mix_batches b ON b.id = m.mix_batch_id
         WHERE b.company_id = co AND b.deleted_at IS NULL AND m.inventory_supplier_id = box.supplier_id)
       OR EXISTS (SELECT 1 FROM public.factory_raw_material_adjustments j
                   WHERE j.company_id = co AND j.supplier_id = box.supplier_id AND j.deleted_at IS NULL) THEN
      RAISE EXCEPTION USING ERRCODE = 'ECR12', MESSAGE = format('supplier %s stock does not match its batches', box.supplier_id);
    END IF;
  END LOOP;

  -- Share the added cost the way the stock rate works: each kilogram taken from
  -- a supplier's stock carries the average of what was in stock at that moment.
  FOR box IN SELECT unnest(ARRAY[41, 46]) AS supplier_id LOOP
    pool_kg := 0;
    pool_value := 0;
    FOR ev IN
      SELECT s.offloaded_at AS at, 0 AS step, s.id, s.received_kg AS kg, NULL::integer AS batch_id,
             CASE WHEN k.id IN (124, 133, 137, 166, 167)
                  THEN (k.rate_per_kg * k.total_kg + coalesce(k.freight, 0)) * (fx - 1) ELSE 0 END AS extra
        FROM public.factory_raw_stock s JOIN public.factory_containers k ON k.id = s.container_id
       WHERE s.company_id = co AND k.supplier_id = box.supplier_id AND s.deleted_at IS NULL AND k.deleted_at IS NULL
      UNION ALL
      SELECT m.created_at, 1, m.id, m.weight_kg, b.id, 0
        FROM public.factory_mix_batch_sources m JOIN public.factory_mix_batches b ON b.id = m.mix_batch_id
       WHERE b.company_id = co AND b.deleted_at IS NULL AND m.inventory_supplier_id = box.supplier_id
       ORDER BY 1, 2, 3
    LOOP
      IF ev.step = 0 THEN
        pool_kg := pool_kg + ev.kg;
        pool_value := pool_value + ev.extra;
        added := added + ev.extra;
      ELSE
        IF ev.kg > pool_kg THEN
          RAISE EXCEPTION USING ERRCODE = 'ECR12', MESSAGE = format('batch source %s takes more than was in stock', ev.id);
        END IF;
        part := CASE WHEN ev.kg = pool_kg THEN pool_value WHEN pool_value = 0 THEN 0
                     ELSE round(pool_value * ev.kg / pool_kg, 7) END;
        pool_kg := pool_kg - ev.kg;
        pool_value := pool_value - part;
        IF part <> 0 THEN
          used := used + part;
          UPDATE public.factory_mix_batch_sources
             SET total_cost = total_cost + part, cost_per_kg = round((total_cost + part) / weight_kg, 7)
           WHERE id = ev.id;
          UPDATE public.factory_mix_batches
             SET total_cost = total_cost + part, cost_per_kg = round((total_cost + part) / total_weight_kg, 7),
                 updated_at = now()
           WHERE id = ev.batch_id;
        END IF;
      END IF;
    END LOOP;
    IF pool_value <> 0 THEN
      stock_value := stock_value + pool_value;
      UPDATE public.factory_suppliers
         SET current_raw_material_cost_per_kg_usd =
               round(current_raw_material_cost_per_kg_usd + pool_value / pool_kg, 8), updated_at = now()
       WHERE id = box.supplier_id AND company_id = co;
    END IF;
  END LOOP;

  FOR box IN
    SELECT k.*, s.id AS stock_id FROM public.factory_containers k
      JOIN public.factory_raw_stock s ON s.container_id = k.id AND s.company_id = co AND s.deleted_at IS NULL
     WHERE k.company_id = co AND k.id IN (124, 133, 137, 166, 167) ORDER BY k.id
  LOOP
    goods := box.rate_per_kg * box.total_kg + coalesce(box.freight, 0);
    -- Clearance paid after offload and the commission are dollars already.
    SELECT coalesce(sum(c.amount), 0) INTO extras FROM public.factory_offload_additional_charges c
     WHERE c.company_id = co AND c.container_id = box.id AND c.currency_code = 'USD' AND c.deleted_at IS NULL;
    receipt_usd := goods * fx;
    IF box.commission_currency_code = 'USD' THEN receipt_usd := receipt_usd + coalesce(box.commission_amount, 0); END IF;
    usd := receipt_usd + extras;
    IF abs(usd - goods * (fx - 1) - box.final_payable_amount_usd) > 0.02 THEN
      RAISE EXCEPTION USING ERRCODE = 'ECR12', MESSAGE = format('container %s has costs that were not reviewed', box.id);
    END IF;

    UPDATE public.factory_containers
       SET fx_rate_to_usd = fx, fx_rate_to_usd_import = fx, fx_rate_to_usd_offload = fx, fx_rate_source = 'manual',
           rate_per_kg_usd = round(usd / box.actual_received_kg, 6),
           final_payable_amount = round(usd / fx, 4), final_payable_amount_usd = round(usd, 4), updated_at = now()
     WHERE id = box.id;
    UPDATE public.factory_raw_stock
       SET cost_per_kg = round(usd / fx / box.actual_received_kg, 6), cost_per_kg_usd = round(usd / box.actual_received_kg, 6)
     WHERE id = box.stock_id;
    UPDATE public.factory_container_receipts
       SET fx_rate_to_usd = fx,
           fixed_cost_per_kg = round(receipt_usd / fx / box.actual_received_kg, 6),
           fixed_cost_per_kg_usd = round(receipt_usd / box.actual_received_kg, 6),
           receipt_value = round(received_kg * round(receipt_usd / fx / box.actual_received_kg, 6), 6),
           receipt_value_usd = round(received_kg * round(receipt_usd / box.actual_received_kg, 6), 6)
     WHERE company_id = co AND container_id = box.id;
    UPDATE public.factory_daybook_entries
       SET fx_rate_to_usd = fx, amount_usd = round(amount_currency * fx, 2)
     WHERE company_id = co AND currency_code = 'EUR'
       AND ((tx_type = 'CONTAINER_IMPORT' AND reference_id = box.id)
         OR (tx_type = 'OFFLOAD_RAW_STOCK' AND reference_id = box.stock_id AND box.id <> 137));
    -- This line also holds the 500 dollar commission, which was counted as euros.
    UPDATE public.factory_daybook_entries
       SET fx_rate_to_usd = fx, amount_currency = round(receipt_usd / fx, 2), amount_usd = round(receipt_usd, 2),
           description = replace(description, '0.537621/kg', round(receipt_usd / fx / box.actual_received_kg, 6) || '/kg')
     WHERE company_id = co AND currency_code = 'EUR' AND tx_type = 'OFFLOAD_RAW_STOCK'
       AND reference_id = box.stock_id AND box.id = 137;

    INSERT INTO public.audit_log(company_id, user_id, username, action, table_name, record_id, record_identifier, changes)
    VALUES (co, 'migration-0117', 'ERP', 'correct-euro-rate', 'factory_containers', box.id, box.container_number,
      jsonb_build_object('rate', fx, 'costBeforeUsd', box.final_payable_amount_usd, 'costAfterUsd', round(usd, 4)));
  END LOOP;

  UPDATE public.voucher_entries
     SET historical_exchange_rate = fx,
         base_debit_amount = transaction_debit_amount * fx, base_credit_amount = transaction_credit_amount * fx,
         debit_amount = round(transaction_debit_amount * fx, 2), credit_amount = round(transaction_credit_amount * fx, 2)
   WHERE company_id = co AND voucher_id IN (8962, 9378, 9594, 10567, 10705);
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 10 THEN RAISE EXCEPTION USING ERRCODE = 'ECR12', MESSAGE = format('%s goods voucher lines changed', changed); END IF;

  -- 3,380 euros of freight, saved in dollars.
  UPDATE public.voucher_entries
     SET debit_amount = sign(debit_amount) * 3380 * fx, credit_amount = sign(credit_amount) * 3380 * fx,
         base_debit_amount = sign(debit_amount) * 3380 * fx, base_credit_amount = sign(credit_amount) * 3380 * fx,
         transaction_debit_amount = sign(debit_amount) * 3380 * fx, transaction_credit_amount = sign(credit_amount) * 3380 * fx
   WHERE company_id = co AND voucher_id = 12431;
  UPDATE public.vouchers SET total_amount = 3380 * fx WHERE id = 12431 AND company_id = co;

  INSERT INTO public.audit_log(company_id, user_id, username, action, table_name, record_id, record_identifier, changes)
  SELECT co, 'migration-0117', 'ERP', 'correct-euro-rate', 'vouchers', v.id, v.voucher_number,
         jsonb_build_object('rate', fx, 'amountUsd', (SELECT sum(e.debit_amount) FROM public.voucher_entries e WHERE e.voucher_id = v.id))
    FROM public.vouchers v WHERE v.company_id = co AND v.id IN (8962, 9378, 9594, 10567, 10705, 12431);
  RAISE NOTICE 'Euro container correction: % added, % in batches, % in stock', round(added, 2), round(used, 2), round(stock_value, 2);
EXCEPTION WHEN SQLSTATE 'ECR12' OR SQLSTATE 'EPL01' THEN
  -- Everything above is undone. EPL01 means the books are closed.
  RAISE NOTICE 'Euro container correction skipped: %', SQLERRM;
END;
$repair$;
