ALTER TABLE property_payments
  ADD COLUMN source_voucher_entry_id integer REFERENCES voucher_entries(id) ON DELETE RESTRICT,
  ADD COLUMN source_book_usd numeric(20,2),
  ADD COLUMN source_cfa_per_usd numeric(20,10);

CREATE UNIQUE INDEX property_payments_source_voucher_entry_unique
  ON property_payments(source_voucher_entry_id);

ALTER TABLE property_payments ADD CONSTRAINT property_payments_source_book_amount_check CHECK (
  (source_voucher_entry_id IS NULL OR
    (voucher_id IS NOT NULL AND source_book_usd IS NOT NULL AND payment_group_id IS NOT NULL AND
     posting_status = 'POSTED' AND module = 'ERP' AND currency = 'CFA'))
  AND (
    (source_book_usd IS NULL AND source_cfa_per_usd IS NULL)
    OR (source_book_usd IS NOT NULL AND source_book_usd > 0 AND source_cfa_per_usd IS NOT NULL AND
        source_cfa_per_usd > 0 AND voucher_id IS NOT NULL AND
        payment_group_id LIKE 'HISTORICAL-RENT-%')
  )
);

-- Generic voucher and payment lifecycles must not retire a linked historic
-- voucher or change any of its lines, even if they never opened Rentals.
CREATE FUNCTION erp_protect_rental_source_voucher() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  before_company integer;
  before_voucher integer;
  after_company integer;
  after_voucher integer;
BEGIN
  IF TG_TABLE_NAME = 'vouchers' THEN
    IF TG_OP <> 'INSERT' THEN
      before_company := OLD.company_id;
      before_voucher := OLD.id;
    END IF;
    IF TG_OP <> 'DELETE' THEN
      after_company := NEW.company_id;
      after_voucher := NEW.reversal_of_voucher_id;
    END IF;
  ELSE
    IF TG_OP <> 'INSERT' THEN
      before_company := OLD.company_id;
      before_voucher := OLD.voucher_id;
    END IF;
    IF TG_OP <> 'DELETE' THEN
      after_company := NEW.company_id;
      after_voucher := NEW.voucher_id;
    END IF;
  END IF;
  IF EXISTS (
    SELECT 1 FROM property_payments p
    WHERE p.source_voucher_entry_id IS NOT NULL AND (
      (p.company_id = before_company AND p.voucher_id = before_voucher) OR
      (p.company_id = after_company AND p.voucher_id = after_voucher)
    )
  ) THEN
    RAISE EXCEPTION 'HISTORICAL_RENT_SOURCE_VOUCHER_REQUIRES_REVIEWED_CORRECTION';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE INDEX property_payments_historical_source_voucher_idx
  ON property_payments(company_id, voucher_id) WHERE source_voucher_entry_id IS NOT NULL;

CREATE TRIGGER protect_historical_rental_voucher
BEFORE INSERT OR UPDATE OR DELETE ON vouchers
FOR EACH ROW EXECUTE FUNCTION erp_protect_rental_source_voucher();

CREATE TRIGGER protect_historical_rental_voucher_entries
BEFORE INSERT OR UPDATE OR DELETE ON voucher_entries
FOR EACH ROW EXECUTE FUNCTION erp_protect_rental_source_voucher();

CREATE FUNCTION erp_protect_rental_source_payment() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND OLD.source_book_usd IS NOT NULL THEN
    RAISE EXCEPTION 'HISTORICAL_RENT_SOURCE_PAYMENT_REQUIRES_REVIEWED_CORRECTION';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF NEW.source_voucher_entry_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM voucher_entries e
    JOIN vouchers v ON v.id = e.voucher_id AND v.company_id = e.company_id
    WHERE e.id = NEW.source_voucher_entry_id AND e.company_id = NEW.company_id
      AND e.voucher_id = NEW.voucher_id AND v.deleted_at IS NULL AND NOT v.optional
  ) THEN
    RAISE EXCEPTION 'HISTORICAL_RENT_SOURCE_PAYMENT_MISMATCH';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER protect_historical_rental_payments
BEFORE INSERT OR UPDATE OR DELETE ON property_payments
FOR EACH ROW EXECUTE FUNCTION erp_protect_rental_source_payment();
