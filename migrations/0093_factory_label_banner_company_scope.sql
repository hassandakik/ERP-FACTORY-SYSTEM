-- Keep the previous shared rows intact for image recovery. The application
-- must not read these rows as a fallback for another company's printing.
CREATE TABLE public.factory_label_design_colors (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES public.companies(id),
  slug text NOT NULL,
  label text NOT NULL,
  color_hex text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamp NOT NULL DEFAULT now(),
  image_data text,
  image_updated_at timestamp,
  CONSTRAINT factory_label_design_colors_company_slug_key UNIQUE (company_id, slug)
);

-- The owner identified the four current automatic H&M slots as German Goods.
-- Retain these exact bytes only for the single matching active Factory company.
-- The earlier overwritten images cannot be inferred from the shared rows.
WITH german AS (
  SELECT min(id) AS id FROM public.companies
  WHERE lower(btrim(name)) = 'german goods'
    AND company_type IN ('factory', 'factory_v2') AND active
  HAVING count(*) = 1
)
INSERT INTO public.factory_label_design_colors
  (company_id, slug, label, color_hex, sort_order, is_default, image_data, image_updated_at)
SELECT german.id, old.slug, old.label, old.color_hex, old.sort_order, true, old.image_data, old.image_updated_at
FROM german CROSS JOIN public.label_design_colors AS old
WHERE old.slug IN ('white', 'purple', 'green', 'gold') AND old.image_data IS NOT NULL;

ALTER TABLE public.factory_label_design_colors ENABLE ROW LEVEL SECURITY;
CREATE POLICY factory_label_design_colors_scope ON public.factory_label_design_colors
  USING (public.erp_company_scope_matches(company_id))
  WITH CHECK (public.erp_company_scope_matches(company_id));
