ALTER TABLE property_payments
  ADD COLUMN source_rounding_residual_cfa numeric(30,12),
  ADD COLUMN source_original_rent_account_id integer REFERENCES ledger_accounts(id) ON DELETE RESTRICT,
  ADD COLUMN source_prepaid_account_id integer REFERENCES ledger_accounts(id) ON DELETE RESTRICT,
  ADD COLUMN source_voucher_digest text,
  ADD COLUMN source_month_preimage jsonb;

ALTER TABLE property_payments DROP CONSTRAINT property_payments_source_book_amount_check;
ALTER TABLE property_payments ADD CONSTRAINT property_payments_source_book_amount_check CHECK (
  (source_voucher_entry_id IS NULL OR
    (voucher_id IS NOT NULL AND source_book_usd IS NOT NULL AND payment_group_id IS NOT NULL AND
     posting_status IN ('POSTED', 'VOID') AND module = 'ERP' AND currency = 'CFA'))
  AND (
    (source_book_usd IS NULL AND source_cfa_per_usd IS NULL)
    OR (source_book_usd IS NOT NULL AND source_book_usd > 0 AND source_cfa_per_usd IS NOT NULL AND
        source_cfa_per_usd > 0 AND voucher_id IS NOT NULL AND
        payment_group_id LIKE 'HISTORICAL-RENT-%')
  )
);

-- Only an audited source-specific batch may void a historic split, and in
-- that transition only its posting status can change. Source and FX data stay.
CREATE OR REPLACE FUNCTION erp_protect_rental_source_payment() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND OLD.source_book_usd IS NOT NULL THEN
    IF TG_OP = 'UPDATE'
       AND OLD.company_id = 9 AND OLD.posting_status = 'POSTED' AND NEW.posting_status = 'VOID'
       AND OLD.payment_group_id = current_setting('app.depot_historical_void_group', true)
       AND (to_jsonb(NEW) - 'posting_status') = (to_jsonb(OLD) - 'posting_status')
    THEN RETURN NEW; END IF;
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

CREATE OR REPLACE FUNCTION erp_protect_rental_source_voucher() RETURNS trigger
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
    SELECT 1 FROM property_monthly_ledger m JOIN property_payments p ON p.ledger_row_id = m.id
    WHERE p.company_id = m.company_id AND p.source_book_usd IS NOT NULL AND p.posting_status = 'POSTED'
      AND (
        (m.company_id = before_company AND m.accrual_voucher_id = before_voucher)
        OR (m.company_id = after_company AND m.accrual_voucher_id = after_voucher)
      )
  ) THEN
    IF TG_TABLE_NAME = 'vouchers' AND TG_OP = 'INSERT'
      AND current_setting('app.depot_recognition_reversal_id', true) = after_voucher::text
    THEN RETURN NEW; END IF;
    RAISE EXCEPTION 'HISTORICAL_RENT_RECOGNITION_REQUIRES_REVIEWED_CORRECTION';
  END IF;
  IF EXISTS (
    SELECT 1 FROM property_payments p
    WHERE p.source_voucher_entry_id IS NOT NULL AND p.posting_status = 'POSTED' AND (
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
