ALTER TABLE public.stock_transfer_vouchers
  ADD COLUMN charge_lifecycle jsonb,
  ADD CONSTRAINT stock_transfer_charge_lifecycle_shape CHECK (
    charge_lifecycle IS NULL OR (
      jsonb_typeof(charge_lifecycle) = 'object' AND
      COALESCE(charge_lifecycle->>'status', '') IN ('draft','finalizing','posted','reversed') AND
      jsonb_typeof(charge_lifecycle->'revision') IS NOT DISTINCT FROM 'number'
    )
  );

CREATE OR REPLACE FUNCTION public.protect_stock_transfer_charge_posting() RETURNS trigger
LANGUAGE plpgsql SET search_path TO pg_catalog, public AS $$
DECLARE
  old_key integer;
  new_key integer;
  blocked boolean;
BEGIN
  IF TG_TABLE_NAME = 'stock_transfer_vouchers' THEN
    blocked := OLD.charge_voucher_id IS NOT NULL OR COALESCE(OLD.charge_lifecycle->>'status', '') = 'draft';
    IF blocked AND TG_OP = 'UPDATE' THEN
      -- Only the versioned lifecycle service writes this state column.
      blocked := (to_jsonb(OLD) - 'charge_lifecycle') IS DISTINCT FROM (to_jsonb(NEW) - 'charge_lifecycle');
    END IF;
    IF NOT blocked AND TG_OP = 'UPDATE' AND NEW.charge_voucher_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.vouchers transfer_v
      JOIN public.vouchers journal_v ON journal_v.id = NEW.charge_voucher_id
        AND journal_v.company_id = transfer_v.company_id
        AND journal_v.voucher_date = transfer_v.voucher_date
      WHERE transfer_v.id = NEW.voucher_id AND transfer_v.voucher_type = 'Stock Transfer'
        AND transfer_v.deleted_at IS NULL AND transfer_v.optional IS FALSE
        AND journal_v.voucher_type = 'Journal' AND journal_v.source_module = 'STOCK_TRANSFER_ORDER_CHARGES'
        AND journal_v.deleted_at IS NULL AND journal_v.optional IS FALSE
    ) THEN
      RAISE EXCEPTION 'Stock transfer charge journal does not match its source order'
        USING ERRCODE = '23514', CONSTRAINT = 'stock_transfer_charge_posting_scope';
    END IF;
  ELSIF TG_TABLE_NAME = 'stock_transfer_items' THEN
    IF TG_OP <> 'INSERT' THEN old_key := OLD.transfer_id; END IF;
    IF TG_OP <> 'DELETE' THEN new_key := NEW.transfer_id; END IF;
    SELECT EXISTS (SELECT 1 FROM public.stock_transfer_vouchers s
      WHERE s.id IN (old_key, new_key) AND (s.charge_voucher_id IS NOT NULL OR s.charge_lifecycle->>'status' = 'draft')) INTO blocked;
  ELSE
    IF TG_TABLE_NAME = 'voucher_entries' THEN
      IF TG_OP <> 'INSERT' THEN old_key := OLD.voucher_id; END IF;
      IF TG_OP <> 'DELETE' THEN new_key := NEW.voucher_id; END IF;
    ELSE
      old_key := OLD.id;
    END IF;
    SELECT EXISTS (SELECT 1 FROM public.stock_transfer_vouchers s
      WHERE (s.charge_voucher_id IS NOT NULL OR s.charge_lifecycle->>'status' = 'draft') AND
        (s.voucher_id IN (old_key, new_key) OR s.charge_voucher_id IN (old_key, new_key))) INTO blocked;
    IF NOT blocked THEN
      SELECT EXISTS (SELECT 1 FROM public.vouchers v WHERE v.id IN (old_key, new_key)
        AND v.source_module = 'STOCK_TRANSFER_ORDER_CHARGE_CORRECTION') INTO blocked;
    END IF;
  END IF;

  IF blocked THEN
    RAISE EXCEPTION 'Posted stock transfer charges cannot be edited or reversed independently'
      USING ERRCODE = '23514', CONSTRAINT = 'stock_transfer_charge_posting_locked';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
