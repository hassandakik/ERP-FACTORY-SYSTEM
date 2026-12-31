-- The ids of the bales each BALE_STOCK_ENTRY event lists, stored with the event.
-- The Factory Daybook links every bale to its latest event. The ids are inside
-- meta_json, so each open, even for one day, parsed every event ever recorded.
-- The expression index of 0108 cannot help: under row security PostgreSQL may
-- not run a function that is not leakproof before the company check.
--
-- PostgreSQL fills the column itself, on this migration and on every later
-- write, with the function 0108 created. Events of other types have none.
-- Existing columns and rows keep their values.
--
-- Rewrites the table under an exclusive lock: about 41,000 rows and 16 MB in
-- production. Deploy at a quiet moment.
ALTER TABLE public.factory_daybook_entries
  ADD COLUMN stock_entry_bale_ids text[] GENERATED ALWAYS AS (
    CASE WHEN tx_type = 'BALE_STOCK_ENTRY' THEN public.factory_stock_entry_event_bale_ids(meta_json) END
  ) STORED;
