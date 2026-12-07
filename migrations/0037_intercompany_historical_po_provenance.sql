-- Existing Excel imports are unchanged. Historical conversions refer to an
-- actual canonical database-evidence manifest and the original ERP PO line,
-- never a fabricated spreadsheet row. Schema expansion only; no PO migration.
ALTER TABLE public.intercompany_import_batches
  ADD COLUMN origin_kind text NOT NULL DEFAULT 'excel';
ALTER TABLE public.intercompany_import_batches
  ADD CONSTRAINT ic_import_origin_kind_check CHECK (origin_kind IN ('excel', 'historical-po'));

ALTER TABLE public.intercompany_trade_line_links
  ALTER COLUMN original_excel_row DROP NOT NULL,
  ADD COLUMN original_po_line_id integer;
ALTER TABLE public.intercompany_trade_line_links
  ADD CONSTRAINT ic_trade_line_origin_check CHECK ((original_excel_row IS NULL) <> (original_po_line_id IS NULL)),
  ADD CONSTRAINT ic_trade_line_original_po_check CHECK (original_po_line_id IS NULL OR original_po_line_id = destination_line_id);
