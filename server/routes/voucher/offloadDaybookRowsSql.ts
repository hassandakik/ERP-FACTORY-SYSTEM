/**
 * One daybook row per container offload, with its charges and the value of its lines.
 * offloadConditions hold literals, code-owned helper output and bind()-generated $n placeholders only.
 */
export function offloadRowsCte(offloadConditions: string[]): string {
  return `offload_rows AS (
          SELECT
            'offload'::text AS row_type,
            co.offloaded_at::date AS sort_date,
            99 AS type_rank,
            co.id AS sort_id,
            jsonb_build_object(
              'id', co.id,
              'containerId', co.container_id,
              'containerNumber', c.container_number,
              'locationId', co.location_id,
              'locationName', l.name,
              'duties', co.duties,
              'officeCharges', co.office_charges,
              'transferCharges', co.transfer_charges,
              'transportFees', co.transport_fees,
              'totalCharges', co.total_charges,
              'totalBales', co.total_bales,
              'additionalCostPerBale', co.additional_cost_per_bale,
              'offloadedAt', co.offloaded_at,
              'itemsTotal', COALESCE(
                (
                  SELECT SUM(coi.total_value)
                  FROM container_offload_items coi
                  WHERE coi.offload_id = co.id
                ),
                0
              )
            ) AS payload
          FROM container_offloads co
          JOIN containers c ON c.id = co.container_id
          LEFT JOIN locations l ON l.id = co.location_id
          WHERE ${offloadConditions.join(" AND ")}
        )`;
}
