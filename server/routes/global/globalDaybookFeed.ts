import {
  revisedImportedPurchaseAmountSql,
  visibleImportedPurchaseAdjustmentSql,
} from "../../services/intercompany/importedPurchaseDaybook";
import {
  visibleHistoricalPurchaseAdjustmentSql,
  historicalPurchaseDaybookAmountSql,
} from "../../services/intercompany/historicalPurchaseDaybook";
import { type JournalInput, runJournalQueries, type JournalFeedResult, type JournalPage } from "./journalFeedQuery";
/**
 * Cross-company All Daybook feed. Like the company Daybook, this is a display
 * union of posted vouchers and container offload events. An offload is NOT a
 * voucher and must not create accounting entries or inflate journal debits.
 *
 * The union happens before counting/pagination, so dates, filters and page
 * totals represent the same rows as the table. Negative IDs are display-only
 * identifiers for offloads; positive IDs continue to identify vouchers.
 */

import { hasLinkedOffloadReadSchema } from "../../services/intercompany/linked-offload-read-model/linkedOffloadReadModel";
import { normalizeSearchText } from "@shared/searchNormalization";
import { operationalHistoricalSupplierGlobalExclusionSql } from "../../services/accounting/internalHistoricalSupplierRoutineVisibility";

import { buildCte } from "./allDaybookCte";

// A PO import already has a posted purchase voucher. Identify it via its
// actual company-scoped PO link, rather than inventing another transaction.
const importedPo = `v.voucher_type IN ('Purchase', 'PurchaseOrder') AND EXISTS (
    SELECT 1 FROM purchase_orders po
    WHERE po.voucher_id = v.id AND po.company_id = v.company_id AND po.container_id IS NOT NULL
  )`;

// An offload row's USD total is the value of its offloaded items.
const offloadTotalAmount = `COALESCE((
    SELECT SUM(coi.total_value) FROM container_offload_items coi
    WHERE coi.offload_id = co.id
  ), 0)`;

// Internal Supplier Partner operational reversals are not user-facing
// Daybook transactions (the normal /api/daybook feed also excludes these).
const SUPPLIER_PARTNER_ROUTINE_EXCLUSIONS = [
  "v.voucher_number NOT LIKE 'SP-OTW-REV-%'",
  "v.voucher_number NOT LIKE 'SP-STOCK-%'",
  "v.voucher_number NOT LIKE 'SP-OPNSTK-%'",
];

/** Without a facet the feed returns one journal page; with one, a page of values. */
export async function getGlobalDaybookFeed(
  input: Omit<JournalInput, "facet"> & { facet?: undefined }
): Promise<JournalPage>;
export async function getGlobalDaybookFeed(input: JournalInput): Promise<JournalFeedResult>;
export async function getGlobalDaybookFeed(input: JournalInput): Promise<JournalFeedResult> {
  const { targetCompanyIds, startDate, endDate, voucherType, currency, optional, search } = input;

  const values: unknown[] = [targetCompanyIds];
  const bind = (value: unknown) => {
    values.push(value);
    return `$${values.length}`;
  };
  const voucherWhere: string[] = [
    "v.company_id = ANY($1::integer[])",
    "v.deleted_at IS NULL",
    // Multi-company operational All Daybook only. Do not remove posted
    // accounting rows or supplier/creditor statement entries.
    operationalHistoricalSupplierGlobalExclusionSql("v"),
  ];
  const offloadWhere: string[] = ["c.company_id = ANY($1::integer[])"];
  // Use the same receipt lifecycle and ownership rules as the company Daybook.
  const linkedDate = "COALESCE(effective.posting_date, effective.held_posting_date)";
  const linkedWhere: string[] = [
    "r.destination_company_id = ANY($1::integer[])",
    "public.ic_linked_receipt_is_active(r.id)",
    "(effective.state = 'active' OR effective.hold)",
    "NOT EXISTS (SELECT 1 FROM container_offloads existing WHERE existing.container_id = c.id)",
  ];
  const resolveStartDate = () => {
    if (startDate) {
      const placeholder = bind(startDate);
      voucherWhere.push(`v.voucher_date >= ${placeholder}::date`);
      offloadWhere.push(`co.offloaded_at >= ${placeholder}::date`);
      linkedWhere.push(`${linkedDate} >= ${placeholder}::date`);
    }
    if (endDate) {
      const placeholder = bind(endDate);
      voucherWhere.push(`v.voucher_date <= ${placeholder}::date`);
      offloadWhere.push(`co.offloaded_at < (${placeholder}::date + INTERVAL '1 day')`);
      linkedWhere.push(`${linkedDate} <= ${placeholder}::date`);
    }
    if (voucherType && voucherType !== "all") {
      if (voucherType === "Offload" || voucherType === "Offload PO") {
        voucherWhere.push("FALSE");
      } else if (voucherType === "Import PO") {
        voucherWhere.push(importedPo);
        offloadWhere.push("FALSE");
      } else if (voucherType === "Stock Transfer" || voucherType === "StockTransfer") {
        voucherWhere.push("v.voucher_type IN ('Stock Transfer', 'StockTransfer')");
        offloadWhere.push("FALSE");
      } else {
        voucherWhere.push(`v.voucher_type = ${bind(voucherType)}`);
        offloadWhere.push("FALSE");
      }
    }
  };
  resolveStartDate();
  if (currency && currency !== "all") {
    voucherWhere.push(`v.currency = ${bind(currency)}`);
    if (currency !== "USD") offloadWhere.push("FALSE");
  }
  if (optional === "active") {
    voucherWhere.push("v.optional = FALSE");
    offloadWhere.push("co.optional = FALSE");
    linkedWhere.push("effective.state = 'active'");
  } else if (optional === "optional") {
    voucherWhere.push("v.optional = TRUE");
    offloadWhere.push("co.optional = TRUE");
    linkedWhere.push("effective.state = 'suspended'");
  }
  if (search?.trim()) {
    const pattern = bind(`%${search.trim()}%`);
    const compactPattern = bind(`%${normalizeSearchText(search.trim())}%`);
    voucherWhere.push(`(
      v.voucher_number ILIKE ${pattern} OR v.description ILIKE ${pattern}
      OR REGEXP_REPLACE(LOWER(COALESCE(v.voucher_number,'')), '[^[:alnum:]]+', '', 'g') LIKE ${compactPattern}
      OR REGEXP_REPLACE(LOWER(COALESCE(v.description,'')), '[^[:alnum:]]+', '', 'g') LIKE ${compactPattern}
      OR EXISTS (
        SELECT 1 FROM purchase_orders po_search
        WHERE po_search.voucher_id = v.id AND po_search.company_id = v.company_id
        AND (po_search.po_number ILIKE ${pattern}
          OR REGEXP_REPLACE(LOWER(COALESCE(po_search.po_number,'')), '[^[:alnum:]]+', '', 'g') LIKE ${compactPattern})
      )
      OR EXISTS (
        SELECT 1 FROM voucher_entries ve_search WHERE ve_search.voucher_id = v.id
        AND (ve_search.narration ILIKE ${pattern}
          OR REGEXP_REPLACE(LOWER(COALESCE(ve_search.narration,'')), '[^[:alnum:]]+', '', 'g') LIKE ${compactPattern})
      )
    )`);
    offloadWhere.push(`(
      c.container_number ILIKE ${pattern} OR l.name ILIKE ${pattern}
      OR REGEXP_REPLACE(LOWER(COALESCE(c.container_number,'')), '[^[:alnum:]]+', '', 'g') LIKE ${compactPattern}
      OR REGEXP_REPLACE(LOWER(COALESCE(l.name,'')), '[^[:alnum:]]+', '', 'g') LIKE ${compactPattern}
      OR EXISTS (
        SELECT 1 FROM purchase_orders po_search
        WHERE po_search.container_id = c.id AND po_search.company_id = c.company_id
          AND (po_search.po_number ILIKE ${pattern}
            OR REGEXP_REPLACE(LOWER(COALESCE(po_search.po_number,'')), '[^[:alnum:]]+', '', 'g') LIKE ${compactPattern})
      )
    )`);
    linkedWhere.push(`(
      c.container_number ILIKE ${pattern} OR l.name ILIKE ${pattern}
      OR REGEXP_REPLACE(LOWER(COALESCE(c.container_number,'')), '[^[:alnum:]]+', '', 'g') LIKE ${compactPattern}
      OR REGEXP_REPLACE(LOWER(COALESCE(l.name,'')), '[^[:alnum:]]+', '', 'g') LIKE ${compactPattern}
      OR EXISTS (
        SELECT 1 FROM purchase_orders po_search
        WHERE po_search.id = t.destination_po_id AND po_search.company_id = r.destination_company_id
          AND (po_search.po_number ILIKE ${pattern}
            OR REGEXP_REPLACE(LOWER(COALESCE(po_search.po_number,'')), '[^[:alnum:]]+', '', 'g') LIKE ${compactPattern})
      )
    )`);
  }

  voucherWhere.push(...SUPPLIER_PARTNER_ROUTINE_EXCLUSIONS);

  const linkedSchema = await hasLinkedOffloadReadSchema();
  if (linkedSchema) voucherWhere.push(visibleHistoricalPurchaseAdjustmentSql, visibleImportedPurchaseAdjustmentSql);
  const includeLinkedOffloads = !offloadWhere.includes("FALSE") && linkedSchema;
  const cte = buildCte({
    importedPo,
    voucherAmount: linkedSchema
      ? `COALESCE((${revisedImportedPurchaseAmountSql}), (${historicalPurchaseDaybookAmountSql}))`
      : "v.total_amount",
    offloadTotalAmount,
    voucherWhere,
    offloadWhere,
    includeLinkedOffloads,
    linkedDate,
    linkedWhere,
  });

  return runJournalQueries(cte, values, bind, input);
}
