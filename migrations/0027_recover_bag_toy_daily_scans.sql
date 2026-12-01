-- Owner-requested Daily Scan recovery for the eleven verified missing
-- bag/toy production references in HMD Factory company 12, Nov 25-30 2026.
-- Use exact source identities; never touch a different tenant/reference,
-- recreate a deleted item, modify existing scans, or invent a scan timestamp.
-- Fresh databases and unrelated environments have no matching source rows.
SELECT set_config('app.current_company_id', '12', true);
WITH verified(id, reference_number, produced, article_code) AS (
  VALUES
    (52138, 'REF310161', DATE '2026-11-25', 'HMD12072'),
    (52148, 'REF310171', DATE '2026-11-25', 'HMD11174'),
    (52149, 'REF310172', DATE '2026-11-25', 'HMD11178'),
    (52362, 'REF310385', DATE '2026-11-26', 'HMD12072'),
    (52363, 'REF310386', DATE '2026-11-26', 'HMD11178'),
    (52364, 'REF310387', DATE '2026-11-26', 'HMD11174'),
    (52915, 'REF310938', DATE '2026-11-30', 'HMD11212'),
    (52916, 'REF310939', DATE '2026-11-30', 'HMD12101'),
    (52917, 'REF310940', DATE '2026-11-30', 'HMD12101'),
    (52918, 'REF310941', DATE '2026-11-30', 'HMD12101'),
    (52919, 'REF310942', DATE '2026-11-30', 'HMD11209')
)
INSERT INTO factory_daily_bale_scans
  (company_id, scan_date, reference_number, article_code, product_name, weight_kg, scanned_by_user_id)
SELECT fb.company_id::text, fb.stock_entry_date, fb.reference_number,
       fb.article_code, fb.product_name, fb.weight_kg, NULL
FROM verified v
JOIN factory_bales fb ON fb.id = v.id
 AND fb.reference_number = v.reference_number
 AND fb.stock_entry_date = v.produced
 AND fb.article_code = v.article_code
WHERE fb.company_id = 12
  AND fb.deleted_at IS NULL
  AND fb.status <> 'DELETED'
  AND LOWER(TRIM(fb.category)) IN ('bags', 'bags & belts', 'toys')
  AND fb.product_name ~* '(^|[^[:alnum:]])(bags?|toys?)([^[:alnum:]]|$)'
ON CONFLICT (company_id, scan_date, reference_number) DO NOTHING;
