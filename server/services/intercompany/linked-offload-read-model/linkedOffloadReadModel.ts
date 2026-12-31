import { receiptAmendmentEnabledFor } from "../receiptAmendmentFeatureGate";
import { readLinkedPartialReturn } from "../linkedReceiptPartialReturnEvidence";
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
import { containers, intercompanyDestinationReceipts, intercompanyTrades, locations } from "@shared/schema";
import { sortOffloadItemsByName } from "@shared/offloadItemSort";
import { db } from "../../../db";
import { sumMoney, toMoney } from "../../../lib/money";
const r = intercompanyDestinationReceipts, t = intercompanyTrades;

export async function hasLinkedOffloadReadSchema() {
  const found = await db.execute<{ present: boolean }>(sql`SELECT
    to_regclass('public.intercompany_trades') IS NOT NULL AND
    to_regclass('public.intercompany_destination_receipts') IS NOT NULL AND
    to_regclass('public.intercompany_destination_receipt_items') IS NOT NULL AS present`);
  return found.rows[0]?.present === true;
}

function receiptReadScope(receiptId: number, companyId: number) {
  return and(
    eq(r.id, receiptId),
    eq(r.destinationCompanyId, companyId),
    activeLinkedReceipt(),
    sql`NOT EXISTS (SELECT 1 FROM container_offloads existing WHERE existing.container_id = ${containers.id})`
  );
}
async function loadReceipt(receiptId: number, companyId: number) {
  const [receipt] = await db
    .select({
      id: r.id, containerId: containers.id,
      priorReturn: sql<boolean>`EXISTS (SELECT 1 FROM public.intercompany_trade_revisions p WHERE p.trade_id=${t.id} AND p.kind='partial_return')`,
      sourceCompanyId: t.sourceCompanyId,
      tradeId: t.id,
      tradeVersion: t.version,
      excelReceipt: sql<boolean>`EXISTS (SELECT 1 FROM public.intercompany_import_batch_containers bc JOIN public.intercompany_import_batches b ON b.id=bc.batch_id WHERE bc.trade_id=${t.id} AND b.origin_kind='excel')`,
      destinationPoId: t.destinationPoId,
      receiptJournalId: r.receiptVoucherId,
      historicalAmendment: sql<boolean>`EXISTS(SELECT 1 FROM public.ic_receipt_amendment_effective a WHERE a.receipt_id=${r.id} AND a.destination_company_id=${r.destinationCompanyId})`,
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
    .where(receiptReadScope(receiptId, companyId))
    .limit(1);
  return receipt;
}

async function projectedReceipt(
  receipt: NonNullable<Awaited<ReturnType<typeof loadReceipt>>>,
  receiptId: number,
  companyId: number,
  rows: Awaited<ReturnType<typeof loadRows>>
) {
  const partial = await readLinkedPartialReturn(db, receipt.tradeId);
  const items = projectReceiptItems(rows, receipt.historicalAmendment ? null : partial);
  const totalBales = sumMoney(items.map((row) => row.quantity)).toString();
  const breakdown = await readLinkedOffloadCharges({
    ...receipt,
    receiptId,
    companyId,
    totalBales,
    bookedLocalTotal: toMoney(receipt.charges).toFixed(2),
    amendedPurchase: receipt.historicalAmendment && partial ? partial : undefined,
  });
  return { partial, items, totalBales, breakdown };
}
function amendmentAvailability(
  receipt: NonNullable<Awaited<ReturnType<typeof loadReceipt>>>,
  receiptId: number,
  partial: Awaited<ReturnType<typeof readLinkedPartialReturn>>
) {
  return (
    !!partial &&
    !receipt.historicalAmendment &&
    !receipt.suspended &&
    process.env.ERP_LINKED_RETURN_REPLAY_PREVIEW_ENABLED === "1" &&
    receiptAmendmentEnabledFor(receipt.tradeId, receiptId)
  );
}
export async function readLinkedOffloadDetail(receiptId: number, companyId: number) {
  if (!(await hasLinkedOffloadReadSchema())) return null;
  const receipt = await loadReceipt(receiptId, companyId);
  if (!receipt) return null;
  const rows = await loadRows(companyId, receiptId);
  if (rows.length === 0 || rows.some((row) => !toMoney(row.quantity).greaterThan(0))) return null;
  const { partial, items, totalBales, breakdown } = await projectedReceipt(receipt, receiptId, companyId, rows);
  return {
    id: -receiptId,
    containerId: receipt.containerId,
    containerNumber: receipt.containerNumber,
    locationId: receipt.locationId,
    locationName: receipt.locationName,
    offloadedAt: receipt.offloadedAt ?? receipt.heldOffloadedAt ?? receipt.originalOffloadedAt,
    linkedReceipt: true,
    linkedDestinationPoId: receipt.destinationPoId,
    linkedTradeId: receipt.tradeId,
    linkedTradeVersion: receipt.tradeVersion,
    linkedReceiptHistoricalAmendmentAvailable: amendmentAvailability(receipt, receiptId, partial),
    ...(receipt.historicalAmendment
      ? { linkedPartialReturnAvailable: false, linkedReceiptHistoricalAmendment: true }
      : partialReturnView({ receipt, partial, items })),
    receiptJournalId: receipt.receiptJournalId,
    companyId,
    optional: receipt.suspended,
    ...(await receiptCapabilities(receipt, partial, companyId)),
    linkedReceiptStockSuspended: receipt.stockSuspended,
    totalBales,
    items,
    officeCharges: "0",
    transferCharges: "0",
    ...breakdown,
    ...(partial ? { liveLandedValue: partial.netLandedCost } : {}),
  };
}

async function loadRows(companyId: number, receiptId: number) {
  const result = await db.execute<{
    id: string;
    stockItemId: number;
    stockItemName: string | null;
    stockItemCode: string | null;
    quantity: string;
    totalValue: string;
  }>(sql`
    SELECT ri.id,ri.stock_item_id AS "stockItemId",s.name AS "stockItemName",s.code AS "stockItemCode",
      ri.quantity::text AS quantity,ri.value_moved::text AS "totalValue"
    FROM public.ic_effective_receipt_items ri
    JOIN public.intercompany_destination_receipts r ON r.id=ri.receipt_id AND r.destination_company_id=${companyId}
    LEFT JOIN stock_items s ON s.id=ri.stock_item_id AND s.company_id=${companyId}
    WHERE ri.receipt_id=${receiptId}
  `);
  const rows = result.rows.map((row) => ({ ...row, id: Number(row.id) }));
  if (rows.some((row) => !Number.isSafeInteger(row.id) || row.id < 1)) throw new Error("Invalid receipt item identity");
  return rows;
}

async function receiptCapabilities(
  receipt: NonNullable<Awaited<ReturnType<typeof loadReceipt>>>,
  partial: Awaited<ReturnType<typeof readLinkedPartialReturn>>,
  companyId: number
) {
  if (partial)
    return {
      linkedReceiptLifecycleVersion: receipt.lifecycleVersion,
      linkedReceiptCorrectionAvailable: false,
      linkedReceiptGitDateOnlyAvailable: false,
      linkedReceiptHoldAvailable: false,
      linkedReceiptHold: receipt.hold === true,
      linkedReceiptPeriodic: receipt.accountingBasis === "historical-periodic",
      linkedReceiptReverseAvailable: !receipt.historicalAmendment && partial.receiptId === receipt.id && await canReverseReceipt(receipt, companyId),
    };
  return {
    linkedReceiptLifecycleVersion: receipt.lifecycleVersion,
    ...receiptCorrectionCapabilities(receipt),
    linkedReceiptReverseAvailable: await canReverseReceipt(receipt, companyId),
  };
}
function receiptCorrectionCapabilities(receipt: NonNullable<Awaited<ReturnType<typeof loadReceipt>>>) {
  const enabled = process.env.LINKED_RECEIPT_CORRECTION_ENABLED !== "0";
  return {
    linkedReceiptCorrectionAvailable: enabled && receipt.hasExactCorrectionEvidence,
    linkedReceiptGitDateOnlyAvailable: enabled && receipt.lifecycleVersion === 1 && receipt.hasGitDateOnlyEvidence,
    linkedReceiptHoldAvailable: enabled && !receipt.gitDateOnlyApplied && !receipt.chargedExcelReceipt,
    linkedReceiptHold: receipt.hold === true,
    linkedReceiptPeriodic: receipt.accountingBasis === "historical-periodic",
  };
}
async function canReverseReceipt(receipt: NonNullable<Awaited<ReturnType<typeof loadReceipt>>>, companyId: number) {
  return (
    process.env.LINKED_RECEIPT_CORRECTION_ENABLED !== "0" &&
    (receipt.accountingBasis === "historical-periodic" || receipt.zeroVarianceExcelReceipt) &&
    !receipt.suspended &&
    receipt.offloadedAt === receipt.originalOffloadedAt &&
    receipt.originalOffloadedAt <= (await companyBusinessDate(companyId)) &&
    (receipt.lifecycleVersion === 1 || receipt.hold === true)
  );
}

function projectReceiptItems(
  rows: Awaited<ReturnType<typeof loadRows>>,
  partial: Awaited<ReturnType<typeof readLinkedPartialReturn>>
) {
  const returned = new Map((partial?.rows ?? []).map((row) => [row.receiptItemId, row.quantity]));
  const items = sortOffloadItemsByName(
    rows.map((row) => ({
      ...row,
      ...(partial
        ? {
            returnedQty: returned.get(row.id) ?? "0",
            netQty: toMoney(row.quantity)
              .minus(returned.get(row.id) ?? "0")
              .toFixed(3),
          }
        : {}),
      rate: toMoney(row.totalValue).dividedBy(row.quantity).toFixed(6),
    }))
  );
  return items;
}

function partialReturnView({
  receipt,
  partial,
  items,
}: {
  receipt: NonNullable<Awaited<ReturnType<typeof loadReceipt>>>;
  partial: Awaited<ReturnType<typeof readLinkedPartialReturn>>;
  items: ReturnType<typeof projectReceiptItems>;
}) {
  return {
    linkedPartialReturnAvailable:
      !partial && !receipt.priorReturn &&
      receipt.excelReceipt &&
      receipt.accountingBasis === "git" &&
      toMoney(receipt.charges).isZero() &&
      !receipt.suspended &&
      receipt.lifecycleVersion === 1,
    ...(partial
      ? {
          linkedPartialReturn: {
            revisionId: partial.revisionId, documentReference: partial.documentReference,
            documentCharges: partial.documentCharges,
            totalCredit: partial.totalCredit,
            netLandedCost: partial.netLandedCost,
            inventoryRelief: partial.inventoryRelief,
            rows: partial.rows.map(({ receiptItemId, reference, quantity }) => ({
              receiptItemId,
              reference,
              quantity,
            })),
          },
          netTotalBales: sumMoney(items.map((row) => row.netQty ?? row.quantity)).toString(),
        }
      : {}),
  };
}
