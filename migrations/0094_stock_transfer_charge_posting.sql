ALTER TABLE public.stock_transfer_vouchers
  ADD COLUMN charge_voucher_id integer REFERENCES public.vouchers(id) ON DELETE RESTRICT,
  ADD COLUMN charge_posting jsonb,
  ADD CONSTRAINT stock_transfer_charge_posting_shape CHECK (
    (charge_voucher_id IS NULL AND charge_posting IS NULL) OR
    (charge_voucher_id IS NOT NULL AND charge_voucher_id <> voucher_id AND
     charge_posting IS NOT NULL AND jsonb_typeof(charge_posting) = 'object' AND
     inventory_applied IS TRUE AND workflow_origin = 'stock_transfer_order')
  );
CREATE UNIQUE INDEX stock_transfer_charge_journal_unique ON public.stock_transfer_vouchers(charge_voucher_id);
CREATE INDEX stock_transfer_charged_voucher_idx ON public.stock_transfer_vouchers(voucher_id) WHERE charge_voucher_id IS NOT NULL;

-- Phase 3 posts a single immutable pair. Existing edit, unpost, revision,
-- delete and journal-retirement paths are not permitted to split that pair.
CREATE FUNCTION public.protect_stock_transfer_charge_posting() RETURNS trigger
LANGUAGE plpgsql SET search_path TO pg_catalog, public AS $$
DECLARE
  old_key integer;
  new_key integer;
  blocked boolean;
BEGIN
  IF TG_TABLE_NAME = 'stock_transfer_vouchers' THEN
    blocked := OLD.charge_voucher_id IS NOT NULL;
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
      WHERE s.id IN (old_key, new_key) AND s.charge_voucher_id IS NOT NULL) INTO blocked;
  ELSE
    IF TG_TABLE_NAME = 'voucher_entries' THEN
      IF TG_OP <> 'INSERT' THEN old_key := OLD.voucher_id; END IF;
      IF TG_OP <> 'DELETE' THEN new_key := NEW.voucher_id; END IF;
    ELSE
      old_key := OLD.id;
    END IF;
    SELECT EXISTS (SELECT 1 FROM public.stock_transfer_vouchers s
      WHERE s.charge_voucher_id IS NOT NULL AND
        (s.voucher_id IN (old_key, new_key) OR s.charge_voucher_id IN (old_key, new_key))) INTO blocked;
  END IF;

  IF blocked THEN
    RAISE EXCEPTION 'Posted stock transfer charges cannot be edited or reversed independently'
      USING ERRCODE = '23514', CONSTRAINT = 'stock_transfer_charge_posting_locked';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER stock_transfer_charges_header_guard
BEFORE UPDATE OR DELETE ON public.stock_transfer_vouchers
FOR EACH ROW EXECUTE FUNCTION public.protect_stock_transfer_charge_posting();
CREATE TRIGGER stock_transfer_charges_line_guard
BEFORE INSERT OR UPDATE OR DELETE ON public.stock_transfer_items
FOR EACH ROW EXECUTE FUNCTION public.protect_stock_transfer_charge_posting();
CREATE TRIGGER stock_transfer_charges_voucher_guard
BEFORE UPDATE OR DELETE ON public.vouchers
FOR EACH ROW EXECUTE FUNCTION public.protect_stock_transfer_charge_posting();
CREATE TRIGGER stock_transfer_charges_entry_guard
BEFORE INSERT OR UPDATE OR DELETE ON public.voucher_entries
FOR EACH ROW EXECUTE FUNCTION public.protect_stock_transfer_charge_posting();
