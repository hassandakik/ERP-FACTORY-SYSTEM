// Extracted from ./registerFactoryStockAllocationV5PaginationRoutes.ts
export function addActiveStockFilter(filterConditions: string[]) {
  filterConditions.push(`(
            ab.stock_available <> 0
            OR ab.total_loaded <> 0
            OR ab.expected_to_load <> 0
            OR EXISTS (
              SELECT 1
              FROM active_orders aof
              JOIN customer_proforma_lines cplf ON cplf.proforma_id = aof.proforma_id
              WHERE cplf.article_code = ab.article_code
            )
          )`);
}
