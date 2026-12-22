-- migrate:no-transaction
-- Indexes for the two audit_log lookups that run inside business writes.
--
-- audit_log is also the idempotency-marker store for stock documents, voucher
-- postings, Factory transfers and lost-bale requests, and the per-record
-- history source. It was indexed only for browsing by company and time, so
-- every "has this request already been recorded?" check and every record
-- history read scanned the whole table while its transaction held a lock:
-- 83% of all blocks the database read from disk.
--
--   * (company_id, table_name, record_id, created_at DESC) serves record
--     history and record-scoped markers.
--   * record_identifier is free text (request keys, voucher numbers) and every
--     lookup is an equality, so it gets a hash index: a btree entry has a size
--     limit that a long identifier would exceed, failing the audit insert and
--     with it the business write.
--
-- Built CONCURRENTLY so audit writes are never blocked while they build. A
-- failed earlier run may leave an INVALID index behind, so each is dropped
-- first and re-running the file is safe. No data and no query result changes.
DROP INDEX CONCURRENTLY IF EXISTS public.audit_log_company_table_record_idx;
CREATE INDEX CONCURRENTLY audit_log_company_table_record_idx
  ON public.audit_log (company_id, table_name, record_id, created_at DESC);

DROP INDEX CONCURRENTLY IF EXISTS public.audit_log_record_identifier_idx;
CREATE INDEX CONCURRENTLY audit_log_record_identifier_idx
  ON public.audit_log USING hash (record_identifier);
