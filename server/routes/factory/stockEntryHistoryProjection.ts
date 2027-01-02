export function historyFinalizedAtSql(companyParam: string) {
  // Stock Entry historically copied entryDate (00:00) into finalized_at. For rows
  // created by the Stock Entry flow, created_at is the real action timestamp.
  // Keep historical/imported data untouched by requiring its attribution snapshot.
  return `CASE
          WHEN fb.finalized_at IS NOT NULL
            AND fb.stock_entry_date IS NOT NULL
            AND fb.finalized_at = fb.stock_entry_date::timestamp
            AND fb.created_at IS NOT NULL
            AND fb.created_at <> fb.finalized_at
            AND EXISTS (
              SELECT 1
              FROM factory_bale_production_attributions fbpa
              WHERE fbpa.bale_id = fb.id
                AND fbpa.company_id = ${companyParam}
            )
          THEN fb.created_at
          ELSE fb.finalized_at
        END`;
}
