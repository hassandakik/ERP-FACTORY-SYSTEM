-- migrate:no-transaction
-- Performance indexes from the 2026-12-09 backend audit (BP-06).
--
-- Built with CREATE INDEX CONCURRENTLY so writes to these tables are never
-- blocked while an index builds. The runner executes this file one statement at
-- a time, outside a transaction. Each index is dropped (if a failed earlier run
-- left it behind, possibly INVALID) and then rebuilt, so re-running the file
-- after a failure is safe.

-- 1. Foreign keys with no index led by the FK column, used by the per-row
--    lookups in container export, credit notes and bale removal.
DROP INDEX CONCURRENTLY IF EXISTS public.container_offloads_container_id_idx;
CREATE INDEX CONCURRENTLY container_offloads_container_id_idx ON public.container_offloads (container_id);
DROP INDEX CONCURRENTLY IF EXISTS public.container_offload_items_offload_id_idx;
CREATE INDEX CONCURRENTLY container_offload_items_offload_id_idx ON public.container_offload_items (offload_id);
DROP INDEX CONCURRENTLY IF EXISTS public.container_offload_items_stock_item_id_idx;
CREATE INDEX CONCURRENTLY container_offload_items_stock_item_id_idx ON public.container_offload_items (stock_item_id);
DROP INDEX CONCURRENTLY IF EXISTS public.container_charges_container_id_idx;
CREATE INDEX CONCURRENTLY container_charges_container_id_idx ON public.container_charges (container_id);
DROP INDEX CONCURRENTLY IF EXISTS public.container_sales_container_id_idx;
CREATE INDEX CONCURRENTLY container_sales_container_id_idx ON public.container_sales (container_id);
DROP INDEX CONCURRENTLY IF EXISTS public.purchase_orders_container_id_idx;
CREATE INDEX CONCURRENTLY purchase_orders_container_id_idx ON public.purchase_orders (container_id);
DROP INDEX CONCURRENTLY IF EXISTS public.po_line_items_po_id_idx;
CREATE INDEX CONCURRENTLY po_line_items_po_id_idx ON public.po_line_items (po_id);
DROP INDEX CONCURRENTLY IF EXISTS public.credit_note_items_voucher_id_idx;
CREATE INDEX CONCURRENTLY credit_note_items_voucher_id_idx ON public.credit_note_items (voucher_id);
DROP INDEX CONCURRENTLY IF EXISTS public.customer_order_bale_removals_order_id_idx;
CREATE INDEX CONCURRENTLY customer_order_bale_removals_order_id_idx ON public.customer_order_bale_removals (order_id);

-- 2. Log tables are read per company, newest first.
DROP INDEX CONCURRENTLY IF EXISTS public.audit_log_company_created_idx;
CREATE INDEX CONCURRENTLY audit_log_company_created_idx ON public.audit_log (company_id, created_at);
DROP INDEX CONCURRENTLY IF EXISTS public.ai_action_log_company_created_idx;
CREATE INDEX CONCURRENTLY ai_action_log_company_created_idx ON public.ai_action_log (company_id, created_at);
DROP INDEX CONCURRENTLY IF EXISTS public.factory_duty_audit_log_company_created_idx;
CREATE INDEX CONCURRENTLY factory_duty_audit_log_company_created_idx ON public.factory_duty_audit_log (company_id, created_at);

-- 3. Trigram indexes for '%term%' searches. punctuationInsensitiveSearch()
--    (server/lib/searchNormalization.ts) ORs an ILIKE on the column with a LIKE
--    on its compacted form; both sides need an index for PostgreSQL to use
--    either, so each searched column gets a plain and a compacted index. The
--    compacted expression must stay identical to the one in that helper.
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

DROP INDEX CONCURRENTLY IF EXISTS public.customers_legal_name_trgm_idx;
CREATE INDEX CONCURRENTLY customers_legal_name_trgm_idx ON public.customers USING gin (legal_name public.gin_trgm_ops);
DROP INDEX CONCURRENTLY IF EXISTS public.customers_legal_name_compact_trgm_idx;
CREATE INDEX CONCURRENTLY customers_legal_name_compact_trgm_idx ON public.customers
  USING gin ((regexp_replace(lower(coalesce(legal_name::text, '')), '[^[:alnum:]]+', '', 'g')) public.gin_trgm_ops);
DROP INDEX CONCURRENTLY IF EXISTS public.suppliers_legal_name_trgm_idx;
CREATE INDEX CONCURRENTLY suppliers_legal_name_trgm_idx ON public.suppliers USING gin (legal_name public.gin_trgm_ops);
DROP INDEX CONCURRENTLY IF EXISTS public.suppliers_legal_name_compact_trgm_idx;
CREATE INDEX CONCURRENTLY suppliers_legal_name_compact_trgm_idx ON public.suppliers
  USING gin ((regexp_replace(lower(coalesce(legal_name::text, '')), '[^[:alnum:]]+', '', 'g')) public.gin_trgm_ops);
DROP INDEX CONCURRENTLY IF EXISTS public.stock_items_name_trgm_idx;
CREATE INDEX CONCURRENTLY stock_items_name_trgm_idx ON public.stock_items USING gin (name public.gin_trgm_ops);
DROP INDEX CONCURRENTLY IF EXISTS public.stock_items_name_compact_trgm_idx;
CREATE INDEX CONCURRENTLY stock_items_name_compact_trgm_idx ON public.stock_items
  USING gin ((regexp_replace(lower(coalesce(name::text, '')), '[^[:alnum:]]+', '', 'g')) public.gin_trgm_ops);
DROP INDEX CONCURRENTLY IF EXISTS public.stock_items_code_trgm_idx;
CREATE INDEX CONCURRENTLY stock_items_code_trgm_idx ON public.stock_items USING gin (code public.gin_trgm_ops);
DROP INDEX CONCURRENTLY IF EXISTS public.stock_items_code_compact_trgm_idx;
CREATE INDEX CONCURRENTLY stock_items_code_compact_trgm_idx ON public.stock_items
  USING gin ((regexp_replace(lower(coalesce(code::text, '')), '[^[:alnum:]]+', '', 'g')) public.gin_trgm_ops);
-- Voucher numbers are searched with ILIKE '%term%' and LIKE 'PREFIX-%'.
DROP INDEX CONCURRENTLY IF EXISTS public.vouchers_voucher_number_trgm_idx;
CREATE INDEX CONCURRENTLY vouchers_voucher_number_trgm_idx ON public.vouchers USING gin (voucher_number public.gin_trgm_ops);
