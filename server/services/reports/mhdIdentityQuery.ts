// Restrict both inventory and sales history to the report user's assigned locations.
// Returned aliases stay on the server. Sold-out items can still match via sales.
export const mhdIdentitySql = `
WITH allowed AS (
  SELECT * FROM unnest($1::int[], $2::int[]) AS scope(company_id,location_id)
), visible AS (
  SELECT i.company_id, i.stock_item_id
  FROM inventory i JOIN allowed USING(company_id,location_id)
  UNION
  SELECT v.company_id, s.stock_item_id
  FROM vouchers v JOIN allowed USING(company_id,location_id)
  JOIN sales_items s ON s.voucher_id=v.id
  WHERE v.voucher_type='Sales' AND v.deleted_at IS NULL AND COALESCE(v.optional,false)=false
    AND ($3::date IS NULL OR v.voucher_date >= $3::date)
    AND ($4::date IS NULL OR v.voucher_date <= $4::date)
)
SELECT i.id,i.company_id AS "companyId",i.code,
  COALESCE(array_agg(a.alias_code) FILTER (WHERE a.alias_code IS NOT NULL),'{}') AS aliases
FROM visible v JOIN stock_items i ON i.id=v.stock_item_id AND i.company_id=v.company_id
LEFT JOIN stock_item_code_aliases a ON a.stock_item_id=i.id AND a.company_id=i.company_id
GROUP BY i.id,i.company_id,i.code`;
