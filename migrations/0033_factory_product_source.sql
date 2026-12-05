-- Independent, optional factory product source. Existing data remains unchanged.
ALTER TABLE public.factory_bale_products ADD COLUMN source text;
