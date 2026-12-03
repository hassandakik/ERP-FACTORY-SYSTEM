-- Data-only repair: existing proforma display names follow the current
-- non-deleted catalogue in the same company. Exact article identity only.
-- Leave unmatched lines, deleted proformas and all commercial terms untouched.
UPDATE public.customer_proforma_lines AS l
SET product_name = f.name
FROM public.customer_proformas AS p
JOIN public.factory_bale_products AS f ON f.company_id = p.company_id
WHERE p.id = l.proforma_id
  AND p.deleted_at IS NULL
  AND f.deleted_at IS NULL
  AND f.article_code = l.article_code
  AND NULLIF(BTRIM(f.name), '') IS NOT NULL
  AND l.product_name IS DISTINCT FROM f.name;
