-- Each Ground Scan selector owns an independent list. Keep every existing
-- observation unchanged; only replace the company-wide uniqueness rules.
-- The All locations list is represented by NULL, not a union of named lists.
LOCK TABLE public.factory_ground_scan_items IN SHARE ROW EXCLUSIVE MODE;

CREATE UNIQUE INDEX factory_ground_scan_items_located_ref_canonical_uidx
  ON public.factory_ground_scan_items (company_id, location_id, upper(btrim(translate(reference_number, U&'\061C\200B\200C\200D\200E\200F\202A\202B\202C\202D\202E\2060\2066\2067\2068\2069\FEFF', ''), U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000')))
  WHERE location_id IS NOT NULL;

CREATE UNIQUE INDEX factory_ground_scan_items_all_ref_canonical_uidx
  ON public.factory_ground_scan_items (company_id, upper(btrim(translate(reference_number, U&'\061C\200B\200C\200D\200E\200F\202A\202B\202C\202D\202E\2060\2066\2067\2068\2069\FEFF', ''), U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000')))
  WHERE location_id IS NULL;

DROP INDEX public.factory_ground_scan_items_company_ref_canonical_uidx;
DROP INDEX public.factory_ground_scan_items_company_reference_uidx;
