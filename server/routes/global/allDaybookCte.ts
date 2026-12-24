// Extracted from ./globalDaybookFeed.ts
import { linkedReceiptEffectiveSql } from "../../services/intercompany/linkedReceiptEffectiveSql";

export function buildCte({
  importedPo,
  voucherAmount = "v.total_amount",
  offloadTotalAmount,
  voucherWhere,
  offloadWhere,
  includeLinkedOffloads,
  linkedDate,
  linkedWhere,
}: {
  importedPo: string;
  voucherAmount?: string;
  /** SQL for an offload row's USD total; reviewed in globalDaybookFeed.ts. */
  offloadTotalAmount: string;
  voucherWhere: string[];
  offloadWhere: string[];
  includeLinkedOffloads: boolean;
  linkedDate: string;
  linkedWhere: string[];
}) {
  return `
    WITH combined AS (
      SELECT
        v.id::integer AS id,
        'voucher'::text AS "entryType",
        NULL::integer AS "offloadId",
        NULL::integer AS "receiptJournalId",
        NULL::integer AS "containerId",
        v.company_id AS "companyId",
        comp.name::text AS "companyName",
        v.voucher_number::text AS "voucherNumber",
        v.voucher_type::text AS "voucherType",
        (${importedPo}) AS "isImportedPo",
        v.voucher_date::date AS "voucherDate",
        (${voucherAmount})::text AS "totalAmount",
        v.currency::text AS currency,
        v.optional AS optional,
        v.description::text AS description,
        v.deleted_at AS "deletedAt",
        (
          SELECT ve.narration FROM voucher_entries ve
          WHERE ve.voucher_id = v.id
            AND ve.narration IS NOT NULL AND ve.narration != ''
          ORDER BY ve.id LIMIT 1
        )::text AS narration
      FROM vouchers v
      INNER JOIN companies comp ON comp.id = v.company_id
      WHERE ${voucherWhere.join(" AND ")}
      UNION ALL
      SELECT
        (-co.id)::integer AS id,
        'offload'::text AS "entryType",
        co.id AS "offloadId",
        NULL::integer AS "receiptJournalId",
        co.container_id AS "containerId",
        c.company_id AS "companyId",
        comp.name::text AS "companyName",
        ('OFFLOAD-' || co.id)::text AS "voucherNumber",
        'Offload'::text AS "voucherType",
        FALSE AS "isImportedPo",
        co.offloaded_at::date AS "voucherDate",
        (${offloadTotalAmount})::text AS "totalAmount",
        'USD'::text AS currency,
        co.optional AS optional,
        (c.container_number ||
          CASE WHEN l.name IS NOT NULL AND l.name <> '' THEN ' — ' || l.name ELSE '' END)::text AS description,
        NULL::timestamp AS "deletedAt",
        NULL::text AS narration
      FROM container_offloads co
      INNER JOIN containers c ON c.id = co.container_id
      INNER JOIN companies comp ON comp.id = c.company_id
      LEFT JOIN locations l ON l.id = co.location_id
      WHERE ${offloadWhere.join(" AND ")}
      ${includeLinkedOffloads ? linkedOffloadUnion(linkedDate, linkedWhere) : ""}
    )`;
}
function linkedOffloadUnion(linkedDate: string, linkedWhere: string[]) {
  return `
      UNION ALL
      SELECT
        (-2147483648::double precision - r.id::double precision) AS id,
        'offload'::text AS "entryType",
        (-r.id)::double precision AS "offloadId",
        r.receipt_voucher_id AS "receiptJournalId",
        c.id AS "containerId",
        r.destination_company_id AS "companyId",
        comp.name::text AS "companyName",
        ('LINKED-OFFLOAD-' || r.id)::text AS "voucherNumber",
        'Offload'::text AS "voucherType",
        FALSE AS "isImportedPo",
        ${linkedDate}::date AS "voucherDate",
        totals.value::text AS "totalAmount",
        'USD'::text AS currency,
        (effective.state = 'suspended') AS optional,
        (c.container_number || CASE WHEN l.name <> '' THEN ' — ' || l.name ELSE '' END)::text AS description,
        NULL::timestamp AS "deletedAt",
        NULL::text AS narration
      FROM intercompany_destination_receipts r
      JOIN intercompany_trades t ON t.id = r.trade_id AND t.state = 'active'
        AND t.destination_company_id = r.destination_company_id AND t.relationship_id = r.relationship_id
      JOIN containers c ON c.id = t.physical_container_id AND c.company_id = t.source_company_id
      JOIN companies comp ON comp.id = r.destination_company_id
      CROSS JOIN LATERAL (${linkedReceiptEffectiveSql}) effective
      JOIN locations l ON l.id = r.location_id AND l.company_id = r.destination_company_id
      JOIN LATERAL (
        SELECT SUM(ri.quantity) AS bales, SUM(ri.value_moved) AS value
        FROM intercompany_destination_receipt_items ri WHERE ri.receipt_id = r.id
      ) totals ON totals.bales > 0
      WHERE ${linkedWhere.join(" AND ")}
      `;
}
