/**
 * Linked receipts have their own immutable IDs; use the negative view namespace
 * so a linked receipt can never reach a legacy offload mutation by ID.
 * This is a read projection, not another voucher or inventory write.
 */
export const linkedOffloadDaybookCte = `
    linked_offload_rows AS (
      SELECT 'offload'::text AS row_type, r.posting_date::date AS sort_date,
        99 AS type_rank, -r.id AS sort_id,
        jsonb_build_object(
          'id', -r.id, 'containerId', c.id, 'containerNumber', c.container_number,
          'locationId', r.location_id, 'locationName', l.name,
          'duties', 0, 'officeCharges', 0, 'transferCharges', 0, 'transportFees', 0,
          'totalCharges', COALESCE((to_jsonb(r)->>'local_charge_total')::numeric, 0),
          'additionalCostPerBale', 0, 'totalBales', totals.bales,
          'offloadedAt', r.posting_date::date, 'itemsTotal', totals.value
        ) AS payload
      FROM intercompany_destination_receipts r
      JOIN intercompany_trades t ON t.id = r.trade_id AND t.state = 'active'
        AND t.destination_company_id = r.destination_company_id AND t.relationship_id = r.relationship_id
      JOIN containers c ON c.id = t.physical_container_id AND c.company_id = t.source_company_id
      JOIN locations l ON l.id = r.location_id AND l.company_id = r.destination_company_id
      JOIN LATERAL (
        SELECT SUM(ri.quantity) AS bales, SUM(ri.value_moved) AS value
        FROM intercompany_destination_receipt_items ri WHERE ri.receipt_id = r.id
      ) totals ON totals.bales > 0
      WHERE r.destination_company_id = $1 AND r.posting_date >= $2::date AND r.posting_date <= $3::date
        AND NOT EXISTS (SELECT 1 FROM container_offloads existing WHERE existing.container_id = c.id)
    )`;
