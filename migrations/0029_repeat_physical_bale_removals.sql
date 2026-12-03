-- A restored physical bale can be removed again. Keep each removal as a separate audit row.
ALTER TABLE public.factory_physical_bale_deletions DROP CONSTRAINT IF EXISTS fpbd_company_bale_unique;
DROP INDEX IF EXISTS public.fpbd_company_bale_unique;
CREATE INDEX fpbd_company_bale_idx ON public.factory_physical_bale_deletions (company_id, bale_id);
