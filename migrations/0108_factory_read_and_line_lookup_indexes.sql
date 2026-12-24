-- migrate:no-transaction
-- Indexes for lookups that read whole tables. No data and no query result changes.
--
--   * stock_transfer_items had only its primary key: every read of a transfer's
--     lines, and every stock-item history or delete check, scanned the table.
--   * draft_pos_sale_items was scanned for the lines of each saved POS draft.
--   * factory_bales is read by production day (the stock-entry date, or the
--     creation date for older imports) by the bales list, the Factory Daybook
--     and staff tracking; each read scanned the company's bales.
--   * The bales list shows the newest bales first; each page sorted every bale of
--     the company to return 100.
--   * A new bale number must be above every existing one. 0096 indexed the REF
--     references; relabelling also looks at the few that do not start with REF.
--   * The Factory Daybook finds the stock-entry events of the bales it shows.
--     The bale ids are inside meta_json, so it parsed every stock-entry event
--     ever recorded on each request.
--
-- Built CONCURRENTLY so writes are never blocked while they build. A failed
-- earlier run may leave an INVALID index behind, so each is dropped first and
-- re-running the file is safe.
DROP INDEX CONCURRENTLY IF EXISTS public.stock_transfer_items_transfer_idx;
CREATE INDEX CONCURRENTLY stock_transfer_items_transfer_idx ON public.stock_transfer_items (transfer_id);

DROP INDEX CONCURRENTLY IF EXISTS public.stock_transfer_items_stock_item_idx;
CREATE INDEX CONCURRENTLY stock_transfer_items_stock_item_idx ON public.stock_transfer_items (stock_item_id);

DROP INDEX CONCURRENTLY IF EXISTS public.draft_pos_sale_items_draft_idx;
CREATE INDEX CONCURRENTLY draft_pos_sale_items_draft_idx ON public.draft_pos_sale_items (draft_id);

DROP INDEX CONCURRENTLY IF EXISTS public.factory_bales_company_production_date_idx;
CREATE INDEX CONCURRENTLY factory_bales_company_production_date_idx
  ON public.factory_bales (company_id, (COALESCE(stock_entry_date, created_at::date)));

DROP INDEX CONCURRENTLY IF EXISTS public.factory_bales_company_newest_idx;
CREATE INDEX CONCURRENTLY factory_bales_company_newest_idx
  ON public.factory_bales (company_id, created_at DESC, id DESC);

DROP INDEX CONCURRENTLY IF EXISTS public.idx_factory_bales_company_other_ref_numeric;
CREATE INDEX CONCURRENTLY idx_factory_bales_company_other_ref_numeric ON public.factory_bales (
  company_id,
  length(ltrim(regexp_replace(reference_number, '[^0-9]', '', 'g'), '0')),
  (ltrim(regexp_replace(reference_number, '[^0-9]', '', 'g'), '0') COLLATE "C")
) WHERE reference_number !~ '^REF[0-9]+' AND reference_number ~ '[0-9]';

-- The ids of the bales a BALE_STOCK_ENTRY event lists, as text. Text that is
-- not JSON, or lists no bales, has none and never fails a write: the check
-- returns before the cast is ever planned, which a CASE in one SQL statement
-- does not promise for constant input. IMMUTABLE is accurate: parsing jsonb
-- depends on nothing but the text. The high cost keeps the planner on the index
-- instead of parsing every event. (The body is a plain string because
-- no-transaction files cannot hold dollar quotes.)
CREATE OR REPLACE FUNCTION public.factory_stock_entry_event_bale_ids(meta text) RETURNS text[]
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE COST 1000 SET search_path TO pg_catalog, public AS '
DECLARE
  bales jsonb;
BEGIN
  IF meta IS NULL OR NOT pg_input_is_valid(meta, ''jsonb'') THEN
    RETURN ARRAY[]::text[];
  END IF;
  bales := meta::jsonb->''bales'';
  IF bales IS NULL OR jsonb_typeof(bales) <> ''array'' THEN
    RETURN ARRAY[]::text[];
  END IF;
  RETURN ARRAY(
    SELECT DISTINCT item->>''id'' FROM jsonb_array_elements(bales) item
     WHERE item->>''id'' ~ ''^[0-9]{1,10}$''
  );
END
';

DROP INDEX CONCURRENTLY IF EXISTS public.factory_daybook_stock_entry_bales_idx;
CREATE INDEX CONCURRENTLY factory_daybook_stock_entry_bales_idx
  ON public.factory_daybook_entries USING gin (public.factory_stock_entry_event_bale_ids(meta_json))
  WHERE tx_type = 'BALE_STOCK_ENTRY';
