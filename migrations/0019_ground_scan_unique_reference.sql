-- A physical reference may only be counted once in a company's shared ground scan.
-- Keep a location-specific observation over an unassigned legacy observation;
-- otherwise keep the newest observation, with id as a deterministic tie-break.
-- No factory_bales, stock balances, or other inventory tables are modified.
LOCK TABLE public.factory_ground_scan_items IN SHARE ROW EXCLUSIVE MODE;

WITH ranked AS (
  SELECT id, row_number() OVER (
    PARTITION BY company_id, upper(btrim(reference_number))
    ORDER BY (location_id IS NOT NULL) DESC, scanned_at DESC, id DESC
  ) AS scan_rank
  FROM public.factory_ground_scan_items
)
DELETE FROM public.factory_ground_scan_items AS scan
USING ranked
WHERE scan.id = ranked.id AND ranked.scan_rank > 1;

CREATE UNIQUE INDEX factory_ground_scan_items_company_reference_uidx
  ON public.factory_ground_scan_items (company_id, upper(btrim(reference_number)));
