-- The Beirut scanner supplied U+200F RIGHT-TO-LEFT MARK before otherwise
-- identical reference numbers. Other Unicode directional/zero-width marks
-- have the same risk. Only Ground Scan observations are changed.
-- Prefer the explicit location, then the already canonical observation, then
-- the newest scan. Retain unique observations and normalize their references.
LOCK TABLE public.factory_ground_scan_items IN SHARE ROW EXCLUSIVE MODE;

WITH keyed AS (
  SELECT id, company_id, location_id, reference_number, scanned_at,
    upper(btrim(translate(reference_number, U&'\061C\200B\200C\200D\200E\200F\202A\202B\202C\202D\202E\2060\2066\2067\2068\2069\FEFF', ''), U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000')) AS canonical_ref
  FROM public.factory_ground_scan_items
), ranked AS (
  SELECT id, row_number() OVER (
    PARTITION BY company_id, canonical_ref
    ORDER BY (location_id IS NOT NULL) DESC,
      (reference_number = canonical_ref) DESC, scanned_at DESC, id DESC
  ) AS scan_rank
  FROM keyed
)
DELETE FROM public.factory_ground_scan_items AS scan
USING ranked
WHERE scan.id = ranked.id AND ranked.scan_rank > 1;

UPDATE public.factory_ground_scan_items
SET reference_number = upper(btrim(translate(reference_number, U&'\061C\200B\200C\200D\200E\200F\202A\202B\202C\202D\202E\2060\2066\2067\2068\2069\FEFF', ''), U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000'))
WHERE reference_number <> upper(btrim(translate(reference_number, U&'\061C\200B\200C\200D\200E\200F\202A\202B\202C\202D\202E\2060\2066\2067\2068\2069\FEFF', ''), U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000'));

-- Retain the prior index during rolling releases so the previous application's
-- explicit ON CONFLICT target remains valid.
CREATE UNIQUE INDEX factory_ground_scan_items_company_ref_canonical_uidx
  ON public.factory_ground_scan_items (company_id, upper(btrim(translate(reference_number, U&'\061C\200B\200C\200D\200E\200F\202A\202B\202C\202D\202E\2060\2066\2067\2068\2069\FEFF', ''), U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000')));
