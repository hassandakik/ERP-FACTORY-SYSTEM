/**
 * Shared read projection for a linked receipt. The original row remains an
 * immutable audit identity; only matched lifecycle events can change the
 * date/state shown in operational pages. Callers still enforce company scope.
 */
export const linkedReceiptEffectiveSql = `
  SELECT
    CASE WHEN e.payload->>'state' = 'suspended' THEN 'suspended' ELSE 'active' END AS state,
    COALESCE((e.payload->>'version')::integer,1) AS version,
    COALESCE(e.payload->>'mode','')='hold' AS hold,
    (e.payload->'stockApplied'='true'::jsonb AND e.payload->>'state'='suspended') IS TRUE AS stock_suspended,
    CASE WHEN e.payload->>'state'='suspended' AND e.payload->>'mode'='hold'
      THEN (e.payload->>'heldPostingDate')::date END AS held_posting_date,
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
        -- Status-only hold: no stock, voucher or date effect. Restore returns
        -- the receipt to the effective date it held when it was suspended.
        (a.payload->>'mode'='hold' AND a.payload->>'action'='suspend' AND a.payload->>'state'='suspended'
          AND a.payload->>'postingDate' IS NULL
          AND a.payload->>'heldPostingDate' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
          AND pg_input_is_valid(a.payload->>'heldPostingDate','date'))
        OR (a.payload->>'mode'='hold' AND a.payload->>'action'='restore' AND a.payload->>'state'='active'
          AND a.payload->>'postingDate' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
          AND pg_input_is_valid(a.payload->>'postingDate','date'))
        OR (a.payload->>'mode'='hold' AND a.payload->>'action'='correct-date'
          AND a.payload->'dateOnly'='true'::jsonb AND a.payload->>'state'='active'
          AND a.payload->>'postingDate' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
          AND pg_input_is_valid(a.payload->>'postingDate','date'))
        OR (a.payload->>'mode'='git-v2-date-only' AND a.payload->>'version'='2'
          AND a.payload->>'action'='correct-date' AND a.payload->'dateOnly'='true'::jsonb
          AND a.payload->>'state'='active' AND a.payload->>'previousPostingDate'=r.posting_date::text
          AND a.payload->>'postingDate' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
          AND pg_input_is_valid(a.payload->>'postingDate','date'))
        OR (a.payload->>'mode' IS NULL AND a.payload->>'version'='2' AND a.payload->>'action'='suspend' AND a.payload->>'state'='suspended'
          AND a.payload->>'postingDate' IS NULL)
        OR (a.payload->>'mode' IS NULL AND a.payload->>'version'='2' AND a.payload->>'action'='correct-date' AND a.payload->>'state'='active'
          AND a.payload->>'postingDate' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
          AND pg_input_is_valid(a.payload->>'postingDate','date'))
        OR (a.payload->>'mode' IS NULL AND a.payload->>'version'='3' AND a.payload->>'action'='restore' AND a.payload->>'state'='active'
          AND a.payload->>'postingDate' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
          AND pg_input_is_valid(a.payload->>'postingDate','date')
          AND EXISTS (SELECT 1 FROM public.intercompany_audit_events old
            WHERE old.event_key='ic-linked-receipt-lifecycle:'||r.id::text||':2'
              AND old.event_type=a.event_type AND old.relationship_id=a.relationship_id
              AND old.source_company_id=a.source_company_id AND old.source_reference=a.source_reference
              AND old.payload->>'receiptId'=r.id::text AND old.payload->>'tradeId'=t.id::text
              AND old.payload->>'destinationCompanyId'=r.destination_company_id::text
              AND old.payload->>'originalPostingDate'=r.posting_date::text
              AND old.payload->>'mode' IS NULL AND old.payload->>'version'='2' AND old.payload->>'action'='suspend' AND old.payload->>'state'='suspended'
              AND old.payload->>'postingDate' IS NULL AND old.payload->>'correctionDate'<=a.payload->>'postingDate'))
      )
    ORDER BY (a.payload->>'version')::integer DESC, a.id DESC LIMIT 1
  ) e ON true
`;
