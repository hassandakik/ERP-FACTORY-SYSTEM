-- 0037 was already deployed with PO provenance only. Preserve its checksum.
-- 0040 defines the final receipt and cancellation guards; do not overwrite them
-- with the superseded function bodies formerly appended to 0037. The guard
-- bodies reference NEW.accounting_basis at execution, not at definition time.
-- No intervening migration writes destination receipts.
-- Historical periodic receipts move only stock. Existing Excel/GIT receipts
-- keep the exact original journal requirement; the old data defaults to git.
ALTER TABLE public.intercompany_destination_receipts
  ADD COLUMN accounting_basis text NOT NULL DEFAULT 'git';
ALTER TABLE public.intercompany_destination_receipts
  ALTER COLUMN receipt_voucher_id DROP NOT NULL;
ALTER TABLE public.intercompany_destination_receipts
  ADD CONSTRAINT ic_receipt_accounting_basis_check CHECK (
    (accounting_basis='git' AND receipt_voucher_id IS NOT NULL) OR
    (accounting_basis='historical-periodic' AND receipt_voucher_id IS NULL)
  );
