import { activeLinkedReceipt } from "../activeLinkedReceipt";
import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import {
  linkedReceiptEffectiveDate,
  linkedReceiptEffectiveHold,
  linkedReceiptEffectiveSuspended,
  linkedReceiptEffectiveVersion,
  linkedReceiptEffectiveStockSuspended,
  linkedReceiptHeldPostingDate,
} from "../linkedReceiptEffectiveFields";
import { readLinkedOffloadCharges } from "./readLinkedOffloadCharges";
import { and, eq, sql } from "drizzle-orm";
import {
  containers,
  intercompanyDestinationReceiptItems,
  intercompanyDestinationReceipts,
  intercompanyTrades,
  locations,
  stockItems,
} from "@shared/schema";
import { sortOffloadItemsByName } from "@shared/offloadItemSort";
import { db } from "../../../db";
import { sumMoney, toMoney } from "../../../lib/money";

const r = intercompanyDestinationReceipts;
const ri = intercompanyDestinationReceiptItems;
const t = intercompanyTrades;

export async function hasLinkedOffloadReadSchema() {
  const found = await db.execute<{ present: boolean }>(sql`SELECT
    to_regclass('public.intercompany_trades') IS NOT NULL AND
    to_regclass('public.intercompany_destination_receipts') IS NOT NULL AND
    to_regclass('public.intercompany_destination_receipt_items') IS NOT NULL AS present`);
  return found.rows[0]?.present === true;
}

export async function readLinkedOffloadDetail(receiptId: number, companyId: number) {
  if (!(await hasLinkedOffloadReadSchema())) return null;
  const [receipt] = await db
    .select({
      containerId: containers.id,
      sourceCompanyId: t.sourceCompanyId,
      tradeId: t.id,
      destinationPoId: t.destinationPoId,
      receiptJournalId: r.receiptVoucherId,
      localVoucherId: sql<number | null>`(to_jsonb(${r})->>'local_charge_voucher_id')::int`,
      containerNumber: containers.containerNumber,
      locationId: r.locationId,
      locationName: locations.name,
      offloadedAt: linkedReceiptEffectiveDate,
      heldOffloadedAt: linkedReceiptHeldPostingDate,
      originalOffloadedAt: r.postingDate,
      suspended: linkedReceiptEffectiveSuspended,
      lifecycleVersion: linkedReceiptEffectiveVersion,
      hold: linkedReceiptEffectiveHold,
      stockSuspended: linkedReceiptEffectiveStockSuspended,
      accountingBasis: r.accountingBasis,
      hasGitDateOnlyEvidence: sql<boolean>`public.erp_git_receipt_v2_date_only_eligible(${r.destinationCompanyId},${r.id})`,
      gitDateOnlyApplied: sql<boolean>`EXISTS (
        SELECT 1 FROM public.intercompany_audit_events a
        WHERE a.event_key='ic-linked-receipt-lifecycle:'||${r.id}::text||':2'
          AND a.event_type='intercompany-linked-receipt-lifecycle'
          AND a.relationship_id=${r.relationshipId} AND a.source_company_id=${t.sourceCompanyId}
          AND a.payload->>'mode'='git-v2-date-only'
      )`,
      hasExactCorrectionEvidence: sql<boolean>`EXISTS (
        SELECT 1 FROM public.intercompany_audit_events a
        WHERE a.event_key='ic-destination-stock-received:' || ${r.id}::text
          AND a.event_type='intercompany-destination-stock-received'
          AND a.relationship_id=${r.relationshipId} AND a.source_company_id=${t.sourceCompanyId}
          AND a.payload->>'tradeId'=${t.id}::text AND a.payload->>'destinationCompanyId'=${r.destinationCompanyId}::text
          AND a.payload->>'stockEvidenceVersion'='linked-receipt-stock-v1'
      )`,
      zeroVarianceExcelReceipt: sql<boolean>`(${r.accountingBasis}='git' AND ${r.localChargeTotal}=0
        AND ${r.localChargeVoucherId} IS NULL AND EXISTS (
          SELECT 1 FROM public.intercompany_import_batch_containers bc
          JOIN public.intercompany_import_batches b ON b.id=bc.batch_id AND b.origin_kind='excel'
          JOIN public.intercompany_audit_events a ON a.event_key='ic-destination-stock-received:'||${r.id}::text
            AND a.event_type='intercompany-destination-stock-received'
            AND a.relationship_id=${r.relationshipId} AND a.source_company_id=${t.sourceCompanyId}
          WHERE bc.trade_id=${t.id} AND a.payload->>'stockEvidenceVersion'='linked-receipt-stock-v2'
            AND a.payload#>>'{stockVarianceSettlement,cogsVariance}'='0.00'
            AND a.payload#>'{stockVarianceSettlement,voucherId}'='null'::jsonb
        ))`,
      chargedExcelReceipt: sql<boolean>`(${r.accountingBasis}='git' AND ${r.localChargeTotal}>0 AND EXISTS (
        SELECT 1 FROM public.intercompany_import_batch_containers bc
        JOIN public.intercompany_import_batches b ON b.id=bc.batch_id
        WHERE bc.trade_id=${t.id} AND b.origin_kind='excel'
      ))`,
      charges: sql<string>`COALESCE(to_jsonb(${r})->>'local_charge_total','0')`,
    })
    .from(r)
    .innerJoin(
      t,
      and(
        eq(t.id, r.tradeId),
        eq(t.state, "active"),
        eq(t.relationshipId, r.relationshipId),
        eq(t.destinationCompanyId, r.destinationCompanyId)
      )
    )
    .innerJoin(containers, and(eq(containers.id, t.physicalContainerId), eq(containers.companyId, t.sourceCompanyId)))
    .innerJoin(locations, and(eq(locations.id, r.locationId), eq(locations.companyId, r.destinationCompanyId)))
    .where(
      and(
        eq(r.id, receiptId),
        eq(r.destinationCompanyId, companyId),
        activeLinkedReceipt(),
        sql`NOT EXISTS (SELECT 1 FROM container_offloads existing WHERE existing.container_id = ${containers.id})`
      )
    )
    .limit(1);
  if (!receipt) return null;

  const rows = await loadRows(companyId, receiptId);
  if (rows.length === 0 || rows.some((row) => !toMoney(row.quantity).greaterThan(0))) return null;
  const items = sortOffloadItemsByName(
    rows.map((row) => ({
      ...row,
      rate: toMoney(row.totalValue).dividedBy(row.quantity).toFixed(6),
    }))
  );
  const totalBales = sumMoney(items.map((row) => row.quantity)).toString();
  const breakdown = await readLinkedOffloadCharges({
    ...receipt,
    receiptId,
    companyId,
    totalBales,
    bookedLocalTotal: toMoney(receipt.charges).toFixed(2),
  });
  return {
    id: -receiptId,
    containerId: receipt.containerId,
    containerNumber: receipt.containerNumber,
    locationId: receipt.locationId,
    locationName: receipt.locationName,
    offloadedAt: receipt.offloadedAt ?? receipt.heldOffloadedAt ?? receipt.originalOffloadedAt,
    linkedReceipt: true,
    receiptJournalId: receipt.receiptJournalId,
    companyId,
    optional: receipt.suspended,
    linkedReceiptLifecycleVersion: receipt.lifecycleVersion,
    linkedReceiptCorrectionAvailable:
      process.env.LINKED_RECEIPT_CORRECTION_ENABLED !== "0" && receipt.hasExactCorrectionEvidence,
    linkedReceiptGitDateOnlyAvailable:
      process.env.LINKED_RECEIPT_CORRECTION_ENABLED !== "0" &&
      receipt.lifecycleVersion === 1 &&
      receipt.hasGitDateOnlyEvidence,
    linkedReceiptHoldAvailable:
      process.env.LINKED_RECEIPT_CORRECTION_ENABLED !== "0" &&
      !receipt.gitDateOnlyApplied &&
      !receipt.chargedExcelReceipt,
    linkedReceiptHold: receipt.hold === true,
    linkedReceiptPeriodic: receipt.accountingBasis === "historical-periodic",
    linkedReceiptReverseAvailable:
      process.env.LINKED_RECEIPT_CORRECTION_ENABLED !== "0" &&
      (receipt.accountingBasis === "historical-periodic" || receipt.zeroVarianceExcelReceipt) &&
      !receipt.suspended &&
      receipt.offloadedAt === receipt.originalOffloadedAt &&
      receipt.originalOffloadedAt <= (await companyBusinessDate(companyId)) &&
      (receipt.lifecycleVersion === 1 || receipt.hold === true),
    linkedReceiptStockSuspended: receipt.stockSuspended,
    totalBales,
    items,
    officeCharges: "0",
    transferCharges: "0",
    ...breakdown,
  };
}

async function loadRows(companyId: number, receiptId: number) {
  return await db
    .select({
      id: ri.id,
      stockItemId: ri.stockItemId,
      stockItemName: stockItems.name,
      stockItemCode: stockItems.code,
      quantity: ri.quantity,
      totalValue: ri.valueMoved,
    })
    .from(ri)
    .innerJoin(r, and(eq(r.id, ri.receiptId), eq(r.destinationCompanyId, companyId)))
    .leftJoin(stockItems, and(eq(stockItems.id, ri.stockItemId), eq(stockItems.companyId, companyId)))
    .where(eq(ri.receiptId, receiptId));
}
