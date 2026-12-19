import { and, eq, gte, lte, sql } from "drizzle-orm";
import {
  fiscalPeriodClosures,
  intercompanyTradeRevisions,
  poLineItems,
  propertiesSupplierAliases,
} from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { MoneyDecimal } from "../../../lib/money";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { CLOSED_PERIOD_LOCK_NAMESPACE } from "../../accounting/closedPeriodGuard";
import { assertHistoricalReceiptAccountingTx } from "../historical-receipt/historicalReceiptAccounting";
import { applyCostDeltasTx, type EditIdentity, type TradeData, rejectEdit } from "../tradeSync";
import { cents, lineTotal } from "../payment-core/tradeRevisionMath";
import { prepareHistoricalCostAdjustment, applyHistoricalCostAdjustmentTx } from "./historicalPoCostAdjustment";
import { lastEffectiveFreightTx } from "../historicalFreightReallocation";
import {
  resolveHistoricalArticleCorrectionTx,
  type HistoricalArticleCorrection,
} from "../resolveHistoricalArticleCorrection";
import { defined } from "@shared/defined";
import type { HistoricalLineAdjustmentInput } from "./historicalLinkedTradeEditRequest";

type LineEdit = HistoricalLineAdjustmentInput["lines"][number];
type SourceLine = TradeData["source"][number]["lines"][number];
type DestinationLine = TradeData["destination"]["lines"][number];
type LineLink = TradeData["links"][number];
type PreparedHistoricalCost = Awaited<ReturnType<typeof prepareHistoricalCostAdjustment>>;

export async function assertHistoricalAdjustmentOpenTx(
  tx: DbTransaction,
  data: TradeData,
  postingDate: string,
  reference: string
) {
  await assertHistoricalReceiptAccountingTx(tx, data, postingDate);
  await assertTransactionCompanyScope(tx, data.trade.sourceCompanyId);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${CLOSED_PERIOD_LOCK_NAMESPACE},${data.trade.sourceCompanyId})`);
  const [closed] = await tx
    .select({ id: fiscalPeriodClosures.id })
    .from(fiscalPeriodClosures)
    .where(
      and(
        eq(fiscalPeriodClosures.companyId, data.trade.sourceCompanyId),
        eq(fiscalPeriodClosures.status, "CLOSED"),
        lte(fiscalPeriodClosures.periodStartDate, postingDate),
        gte(fiscalPeriodClosures.periodEndDate, postingDate)
      )
    )
    .limit(1);
  if (closed) rejectEdit("Properties posting period is closed");
  const [alias] = await tx
    .select({ sourceSupplierId: propertiesSupplierAliases.sourceSupplierId })
    .from(propertiesSupplierAliases)
    .where(
      and(
        eq(propertiesSupplierAliases.propertiesCompanyId, data.trade.sourceCompanyId),
        eq(propertiesSupplierAliases.targetSupplierId, data.source[0].po.supplierId)
      )
    )
    .limit(1);
  if (!alias) rejectEdit("Original supplier centralization alias missing");
  const [used] = await tx
    .select({ id: intercompanyTradeRevisions.id })
    .from(intercompanyTradeRevisions)
    .where(
      and(
        eq(intercompanyTradeRevisions.tradeId, data.trade.id),
        sql`lower(btrim(${intercompanyTradeRevisions.evidence}->>'supplierAdjustmentReference'))=lower(${reference})`
      )
    )
    .limit(1);
  if (used) rejectEdit("This supplier adjustment document was already applied to this trade");
}

function matchedHistoricalLines(edit: LineEdit, a: SourceLine | undefined, b: DestinationLine | undefined) {
  if (
    !a ||
    !b ||
    !new MoneyDecimal(a.quantity).eq(b.quantity) ||
    !cents(a.rate).eq(cents(b.rate)) ||
    !cents(a.lineTotal).eq(cents(b.lineTotal)) ||
    a.itemName !== b.itemName ||
    (!edit.replacementStockItemId && edit.itemName !== a.itemName)
  )
    rejectEdit("Historical source/destination identities or descriptions do not match");
  return { a, b };
}

type LineContext = {
  data: TradeData;
  identity: EditIdentity;
  source: Map<number, SourceLine>;
  destination: Map<number, DestinationLine>;
  links: Map<number, LineLink>;
};

async function articleCorrectionTx(
  tx: DbTransaction,
  ctx: LineContext,
  edit: LineEdit,
  link: LineLink | undefined,
  lines: { a: SourceLine; b: DestinationLine }
) {
  const { a, b } = lines;
  if (edit.replacementStockItemId === undefined) return undefined;
  if (
    !Number.isSafeInteger(edit.replacementStockItemId) ||
    edit.replacementStockItemId <= 0 ||
    !a.stockItemId ||
    !b.stockItemId
  )
    rejectEdit("Verified old and new stock identities required");
  return resolveHistoricalArticleCorrectionTx(tx, ctx.data, ctx.identity, {
    lineLinkId: defined(link, "historical line link").id,
    sourceId: a.id,
    destId: b.id,
    sourceBefore: a.stockItemId,
    destinationBefore: b.stockItemId,
    nameBefore: a.itemName,
    selectedId: edit.replacementStockItemId,
    itemName: edit.itemName,
  });
}

async function historicalLineUpdateTx(tx: DbTransaction, ctx: LineContext, edit: LineEdit) {
  const link = ctx.links.get(edit.lineLinkId);
  const { a, b } = matchedHistoricalLines(
    edit,
    link ? ctx.source.get(link.sourceLineId) : undefined,
    link ? ctx.destination.get(link.destinationLineId) : undefined
  );
  const changedLine = !new MoneyDecimal(a.quantity).eq(edit.quantity) || !cents(a.rate).eq(cents(edit.rate));
  const calculated = lineTotal(edit.quantity, edit.rate);
  const total = changedLine ? calculated : cents(a.lineTotal);
  const correction: HistoricalArticleCorrection | undefined = await articleCorrectionTx(tx, ctx, edit, link, { a, b });
  return {
    changedLine,
    update: {
      sourceId: a.id,
      destId: b.id,
      quantity: edit.quantity,
      rate: cents(edit.rate).toFixed(2),
      lineTotal: total.toFixed(2),
      itemName: correction?.nameAfter ?? a.itemName,
      correction,
    },
  };
}

export type HistoricalLineUpdate = Awaited<ReturnType<typeof historicalLineUpdateTx>>["update"];

export async function buildHistoricalLineUpdatesTx(
  tx: DbTransaction,
  data: TradeData,
  identity: EditIdentity,
  lines: LineEdit[]
) {
  const ctx: LineContext = {
    data,
    identity,
    source: new Map(data.source[0].lines.map((l) => [l.id, l])),
    destination: new Map(data.destination.lines.map((l) => [l.id, l])),
    links: new Map(data.links.map((l) => [l.id, l])),
  };
  let changed = false;
  const articleCorrections: HistoricalArticleCorrection[] = [];
  const updates: HistoricalLineUpdate[] = [];
  for (const edit of [...lines].sort((a, b) => a.lineLinkId - b.lineLinkId)) {
    const { changedLine, update } = await historicalLineUpdateTx(tx, ctx, edit);
    if (update.correction) articleCorrections.push(update.correction);
    if (changedLine || update.correction) changed = true;
    updates.push(update);
  }
  updates.sort((a, b) => a.destId - b.destId);
  return { changed, articleCorrections, updates };
}

export async function writeHistoricalLineUpdatesTx(
  tx: DbTransaction,
  data: TradeData,
  updates: HistoricalLineUpdate[]
) {
  for (const line of updates) {
    const patch = { quantity: line.quantity, rate: line.rate, lineTotal: line.lineTotal };
    await assertTransactionCompanyScope(tx, data.trade.sourceCompanyId);
    await tx
      .update(poLineItems)
      .set({
        ...patch,
        ...(line.correction ? { stockItemId: line.correction.sourceAfter, itemName: line.itemName } : {}),
      })
      .where(eq(poLineItems.id, line.sourceId));
    await assertTransactionCompanyScope(tx, data.trade.destinationCompanyId);
    await tx
      .update(poLineItems)
      .set({
        ...patch,
        ...(line.correction ? { stockItemId: line.correction.destinationAfter, itemName: line.itemName } : {}),
      })
      .where(eq(poLineItems.id, line.destId));
  }
}

export function applyHistoricalEditCostsTx(
  tx: DbTransaction,
  data: TradeData,
  prepared: PreparedHistoricalCost | null,
  input: {
    revisionId: number;
    postingDate: string;
    reason: string;
    identity: EditIdentity;
    delta: InstanceType<typeof MoneyDecimal>;
    documentEvidence: string;
  }
) {
  return prepared
    ? applyHistoricalCostAdjustmentTx(tx, data, prepared, {
        revisionId: input.revisionId,
        postingDate: input.postingDate,
        reason: input.reason,
        actor: input.identity,
      })
    : applyCostDeltasTx(tx, data, {
        revisionId: input.revisionId,
        postingDate: input.postingDate,
        reason: input.reason,
        actorUserId: input.identity.actorUserId,
        poDeltas: [{ poId: data.source[0].po.id, goods: input.delta, charge: new MoneyDecimal(0) }],
        historicalAdjustmentEvidence: input.documentEvidence,
      });
}

export async function prepareHistoricalEditCostTx(
  tx: DbTransaction,
  data: TradeData,
  input: HistoricalLineAdjustmentInput,
  goodsAfter: string,
  tradeId: number
) {
  return input.charges || input.freightPayerChange || (await lastEffectiveFreightTx(tx, tradeId))
    ? await prepareHistoricalCostAdjustment(tx, {
        data,
        goodsAfter,
        requested: input.charges,
        postingDate: input.postingDate,
        payerChange: input.freightPayerChange,
      })
    : null;
}
