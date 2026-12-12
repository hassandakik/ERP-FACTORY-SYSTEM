-- Pressing scans are dated when they were captured, not when a queued scan
-- reaches the server (audit S-15). confirmed_at becomes the capture instant when
-- the device time is within bounds; received_at keeps the server receipt time
-- and confirmed_at_source records which clock dated the scan:
--   server          online scan, or no device time sent: dated on receipt
--   device          queued scan dated by its in-bounds device capture time
--   server_fallback device time sent but out of bounds (future or too old):
--                   dated on receipt and flagged for a supervisor
-- Confirmations are immutable (factory_pressing_confirmations_protect_trg), so
-- existing rows are not backfilled: they were all dated on receipt, keep the
-- constant 'server' default, and a NULL received_at means "= confirmed_at".
-- The now() default is set after the column exists so it applies to new rows only.
ALTER TABLE public.factory_pressing_confirmations
  ADD COLUMN received_at timestamp with time zone,
  ADD COLUMN confirmed_at_source character varying(20) DEFAULT 'server' NOT NULL,
  ADD CONSTRAINT factory_pressing_confirmations_confirmed_at_source_ck
    CHECK (confirmed_at_source IN ('server', 'device', 'server_fallback'));

ALTER TABLE public.factory_pressing_confirmations
  ALTER COLUMN received_at SET DEFAULT now();
