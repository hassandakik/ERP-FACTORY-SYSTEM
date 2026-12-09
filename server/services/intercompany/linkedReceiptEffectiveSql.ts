/**
 * Shared read projection for a linked receipt. The original row remains an
 * immutable audit identity; only matched lifecycle events can change the
 * date/state shown in operational pages. Callers still enforce company scope.
 */
export const linkedReceiptEffectiveSql = `
  SELECT
    CASE WHEN e.payload->>'state' = 'suspended' THEN 'suspended' ELSE 'active' END AS state,
    COALESCE((e.payload->>'version')::integer,1) AS version,
    CASE WHEN e.payload->>'state' = 'suspended' THEN NULL::date
         WHEN e.payload->>'state' = 'active' THEN (e.payload->>'postingDate')::date
         ELSE r.posting_date END AS posting_date
  FROM (SELECT 1) AS anchor
  LEFT JOIN LATERAL (
    SELECT a.payload FROM public.intercompany_audit_events a
    WHERE a.event_type='intercompany-linked-receipt-lifecycle'
      AND a.relationship_id=r.relationship_id AND a.source_company_id=t.source_company_id
      AND a.source_reference=t.physical_container_id::text
      AND a.payload->>'receiptId'=r.id::text AND a.payload->>'tradeId'=t.id::text
      AND a.payload->>'destinationCompanyId'=r.destination_company_id::text
      AND a.event_key='ic-linked-receipt-lifecycle:' || r.id::text || ':' || (a.payload->>'version')
      AND a.payload->>'originalPostingDate'=r.posting_date::text
      AND (
        (a.payload->>'version'='2' AND a.payload->>'action'='suspend' AND a.payload->>'state'='suspended'
          AND a.payload->>'postingDate' IS NULL)
        OR (a.payload->>'version'='2' AND a.payload->>'action'='correct-date' AND a.payload->>'state'='active'
          AND a.payload->>'postingDate' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
          AND pg_input_is_valid(a.payload->>'postingDate','date'))
      )
    ORDER BY a.id DESC LIMIT 1
  ) e ON true
`;
