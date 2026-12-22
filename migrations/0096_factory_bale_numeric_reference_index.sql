-- migrate:no-transaction
-- Index for the "largest numeric bale reference" guard that runs inside every
-- bale-creating transaction (server/lib/factoryBaleReferenceMax.ts).
--
-- The guard used to compute MAX(CAST(REGEXP_REPLACE(reference_number, ...)))
-- over every REF bale of the company: a full scan of factory_bales on each
-- call, while the transaction holds the sequence row lock. The guard now reads
-- the single row with the most significant digits from this index. The value
-- it returns is unchanged.
--
-- Built CONCURRENTLY so bale writes are never blocked while it builds. A
-- failed earlier run may leave an INVALID index behind, so it is dropped first
-- and re-running the file is safe.
DROP INDEX CONCURRENTLY IF EXISTS public.idx_factory_bales_company_ref_numeric;
CREATE INDEX CONCURRENTLY idx_factory_bales_company_ref_numeric ON public.factory_bales (
  company_id,
  length(ltrim(regexp_replace(reference_number, '[^0-9]', '', 'g'), '0')),
  (ltrim(regexp_replace(reference_number, '[^0-9]', '', 'g'), '0') COLLATE "C")
) WHERE reference_number ~ '^REF[0-9]+';
