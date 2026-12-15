import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { db } from "../../../db";
import {
  withCommittedHistoricalLifecycleTx,
  hasCommittedHistoricalLifecycleAuthority,
} from "../historical-receipt/committedHistoricalLifecycleAuthority";
import { assertTradeAccess, withTradeScope } from "../tradeSync";
import { and, eq, gte, lte, sql } from "drizzle-orm";
import {
  fiscalPeriodClosures,
  intercompanyTradeRevisions,
  poLineItems,
  propertiesSupplierAliases,
} from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { MoneyDecimal, sumMoney } from "../../../lib/money";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { CLOSED_PERIOD_LOCK_NAMESPACE } from "../../accounting/closedPeriodGuard";
import { auditDigest, validCutoverDate } from "../payment-core/cutoverAuditCore";
import { assertHistoricalReceiptAccountingTx } from "../historical-receipt/historicalReceiptAccounting";
import {
  beginRevisionTx,
  completeRevisionTx,
  applyCostDeltasTx,
  requireUnreceived,
  type EditIdentity,
  type LinkedTradeEditInput,
  type TradeData,
  loadTradeTx,
  rejectEdit,
  validateRequestKey,
} from "../tradeSync";
import { IMPORT_LOCK } from "../tradeSyncLoadTradeTx";
import { cents, lineTotal, fullPoCost } from "../payment-core/tradeRevisionMath";
import { releaseEditOverallocationTx } from "../payment-core/paymentAllocationCore";
import {
  prepareHistoricalCostAdjustment,
  applyHistoricalCostAdjustmentTx,
  normalizeHistoricalCharges,
  type HistoricalChargeAmounts,
} from "./historicalPoCostAdjustment";
import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import { lastEffectiveFreightTx, type HistoricalFreightPayerChange } from "../historicalFreightReallocation";
import { normalizeFreightCreditor } from "@shared/historicalFreightReallocation";
import {
  resolveHistoricalArticleCorrectionTx,
  type HistoricalArticleCorrection,
} from "../resolveHistoricalArticleCorrection";
import { defined } from "@shared/defined";

export type HistoricalLineAdjustmentInput = Omit<LinkedTradeEditInput, "lines"> & {
  lines: (LinkedTradeEditInput["lines"][number] & { replacementStockItemId?: number })[];
  supplierAdjustmentReference: string;
  documentEvidence: string;
  confirmedNewSupplierAdjustment: true;
  charges?: HistoricalChargeAmounts;
  freightPayerChange?: HistoricalFreightPayerChange;
};

/** Only a new documented supplier goods adjustment. No old invoice rewrite,
 * cash transfer, freight correction or inventory/COGS modification. */
export async function rehearseHistoricalLinkedTradeEditTx(
  tx: DbTransaction,
  input: HistoricalLineAdjustmentInput,
  identity: EditIdentity,
  trade: TradeData["trade"]
) {
  if (!(
    (process.env.NODE_ENV === "test" && hasRolePermission(identity.actorRole, "system.developer")) ||
    hasCommittedHistoricalLifecycleAuthority(tx, trade.id, "goods-adjustment")
  ))
    throw new Error("Historical PO editing requires disposable rehearsal or a committed demo trade");
  validateRequestKey(input.requestKey);
  if (
    input.tradeId !== trade.id ||
    ![trade.sourceCompanyId, trade.destinationCompanyId].includes(identity.initiatingCompanyId) ||
    !validCutoverDate(input.postingDate) ||
    !Number.isSafeInteger(input.expectedVersion) ||
    input.expectedVersion < 1 ||
    !input.reason?.trim() ||
    input.reason.length > 1000 ||
    !Array.isArray(input.lines) ||
    !input.lines.length ||
    input.lines.length > 3000 ||
    input.confirmedNewSupplierAdjustment !== true ||
    typeof input.supplierAdjustmentReference !== "string" ||
    input.supplierAdjustmentReference.trim().length < 5 ||
    input.supplierAdjustmentReference.length > 180 ||
    typeof input.documentEvidence !== "string" ||
    input.documentEvidence.trim().length < 8 ||
    input.documentEvidence.length > 2000
  )
    rejectEdit("Verified company pair and new supplier adjustment evidence required");
  // A disposable rehearsal authorizes the same verified company pair that the
  // committed lifecycle grant sets, so paired article and freight evidence
  // (stored in both companies) is checked under the same database scope.
  if (!hasCommittedHistoricalLifecycleAuthority(tx, trade.id, "goods-adjustment"))
    await tx.execute(
      sql`SELECT set_config('app.authorized_company_ids',${[trade.sourceCompanyId, trade.destinationCompanyId].sort((a, b) => a - b).join(",")},true)`
    );
  const reference = input.supplierAdjustmentReference.trim(),
    documentEvidence = input.documentEvidence.trim();
  if (input.freightPayerChange) {
    normalizeFreightCreditor(input.freightPayerChange.creditor);
    if (input.freightPayerChange.confirmedUnpaidFreight !== true)
      rejectEdit("Confirm reviewed unpaid freight before changing its creditor");
  }
  const fingerprint = auditDigest({
    tradeId: input.tradeId,
    expectedVersion: input.expectedVersion,
    postingDate: input.postingDate,
    reason: input.reason.trim(),
    reference,
    documentEvidence,
    lines: [...input.lines].sort((a, b) => a.lineLinkId - b.lineLinkId),
    ...(input.charges ? { charges: normalizeHistoricalCharges(input.charges) } : {}),
    ...(input.freightPayerChange ? { freightPayerChange: input.freightPayerChange } : {}),
  });
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${IMPORT_LOCK},${trade.sourceCompanyId})`);
  const [duplicate] = await tx
    .select()
    .from(intercompanyTradeRevisions)
    .where(eq(intercompanyTradeRevisions.requestKey, input.requestKey));
  if (duplicate) {
    const e = duplicate.evidence as { historicalAdjustment?: boolean; requestFingerprint?: string };
    if (
      duplicate.tradeId !== input.tradeId ||
      duplicate.kind !== "line_edit" ||
      duplicate.state !== "completed" ||
      e.historicalAdjustment !== true ||
      e.requestFingerprint !== fingerprint
    )
      rejectEdit("Historical adjustment request key was reused with different evidence", "IC_EDIT_REPLAY");
    return {
      tradeId: input.tradeId,
      revisionId: duplicate.id,
      version: duplicate.revisionNumber,
      landedCost: duplicate.amountAfter,
      replayed: true,
    };
  }
  const data = await loadTradeTx(tx, input.tradeId, true, true);
  requireUnreceived(data);
  if (
    data.originKind !== "historical-po" ||
    data.source.length !== 1 ||
    data.physical.deletedAt ||
    !data.policy.tradeEnabled ||
    data.trade.version !== input.expectedVersion ||
    data.trade.sourceCompanyId !== trade.sourceCompanyId ||
    data.trade.destinationCompanyId !== trade.destinationCompanyId
  )
    rejectEdit("Verified unchanged historical single-PO trade required");
  await assertHistoricalReceiptAccountingTx(tx, data, input.postingDate);
  await assertTransactionCompanyScope(tx, data.trade.sourceCompanyId);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${CLOSED_PERIOD_LOCK_NAMESPACE},${data.trade.sourceCompanyId})`);
  const [closed] = await tx
    .select({ id: fiscalPeriodClosures.id })
    .from(fiscalPeriodClosures)
    .where(
      and(
        eq(fiscalPeriodClosures.companyId, data.trade.sourceCompanyId),
        eq(fiscalPeriodClosures.status, "CLOSED"),
        lte(fiscalPeriodClosures.periodStartDate, input.postingDate),
        gte(fiscalPeriodClosures.periodEndDate, input.postingDate)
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
  if (
    input.lines.length !== data.links.length ||
    new Set(input.lines.map((l) => l.lineLinkId)).size !== input.lines.length
  )
    rejectEdit("Submit each linked row exactly once");
  const source = new Map(data.source[0].lines.map((l) => [l.id, l]));
  const destination = new Map(data.destination.lines.map((l) => [l.id, l]));
  const links = new Map(data.links.map((l) => [l.id, l]));
  let changed = false;
  const articleCorrections: HistoricalArticleCorrection[] = [];
  const updates = [];
  for (const edit of [...input.lines].sort((a, b) => a.lineLinkId - b.lineLinkId)) {
    const link = links.get(edit.lineLinkId);
    const a = link ? source.get(link.sourceLineId) : undefined,
      b = link ? destination.get(link.destinationLineId) : undefined;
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
    const changedLine = !new MoneyDecimal(a.quantity).eq(edit.quantity) || !cents(a.rate).eq(cents(edit.rate));
    const calculated = lineTotal(edit.quantity, edit.rate);
    const total = changedLine ? calculated : cents(a.lineTotal);
    let correction: HistoricalArticleCorrection | undefined;
    if (edit.replacementStockItemId !== undefined) {
      if (
        !Number.isSafeInteger(edit.replacementStockItemId) ||
        edit.replacementStockItemId <= 0 ||
        !a.stockItemId ||
        !b.stockItemId
      )
        rejectEdit("Verified old and new stock identities required");
      correction = await resolveHistoricalArticleCorrectionTx(tx, data, identity, {
        lineLinkId: defined(link, "historical line link").id,
        sourceId: a.id,
        destId: b.id,
        sourceBefore: a.stockItemId,
        destinationBefore: b.stockItemId,
        nameBefore: a.itemName,
        selectedId: edit.replacementStockItemId,
        itemName: edit.itemName,
      });
      articleCorrections.push(correction);
    }
    if (changedLine || correction) changed = true;
    updates.push({
      sourceId: a.id,
      destId: b.id,
      quantity: edit.quantity,
      rate: cents(edit.rate).toFixed(2),
      lineTotal: total.toFixed(2),
      itemName: correction?.nameAfter ?? a.itemName,
      correction,
    });
  }
  updates.sort((a, b) => a.destId - b.destId);
  const goods = sumMoney(updates.map((l) => cents(l.lineTotal))),
    delta = goods.minus(cents(data.source[0].po.itemsTotal ?? "0"));
  const prepared =
    input.charges || input.freightPayerChange || (await lastEffectiveFreightTx(tx, trade.id))
      ? await prepareHistoricalCostAdjustment(
          tx,
          data,
          goods.toFixed(2),
          input.charges,
          input.postingDate,
          input.freightPayerChange
        )
      : null;
  if (!changed && !prepared?.plan.changed.length && !prepared?.payerChanged)
    rejectEdit("No historical article, quantity, rate, charge or freight creditor changed");
  const next = prepared ? cents(prepared.plan.landed) : fullPoCost(data.destination.po).plus(delta);
  if (!goods.gt(0) || !next.gt(0)) rejectEdit("Revised goods and landed cost must remain positive");
  const revision = await beginRevisionTx(tx, data, {
    expectedVersion: input.expectedVersion,
    requestKey: input.requestKey,
    kind: "line_edit",
    actorUserId: identity.actorUserId,
    initiatingCompanyId: identity.initiatingCompanyId,
    postingDate: input.postingDate,
    amountAfter: next.toFixed(2),
    reason: input.reason.trim(),
    evidence: {
      historicalAdjustment: true,
      requestFingerprint: fingerprint,
      supplierAdjustmentReference: reference,
      documentEvidence,
      lines: updates,
      ...(articleCorrections.length ? { articleCorrections } : {}),
      ...(prepared ? { costAdjustment: prepared.evidence } : {}),
    },
  });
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
  const result = prepared
    ? await applyHistoricalCostAdjustmentTx(tx, data, prepared, {
        revisionId: revision.id,
        postingDate: input.postingDate,
        reason: input.reason.trim(),
        actor: identity,
      })
    : await applyCostDeltasTx(tx, data, {
        revisionId: revision.id,
        postingDate: input.postingDate,
        reason: input.reason.trim(),
        actorUserId: identity.actorUserId,
        poDeltas: [{ poId: data.source[0].po.id, goods: delta, charge: new MoneyDecimal(0) }],
        historicalAdjustmentEvidence: documentEvidence,
      });
  const releasedCredit = await releaseEditOverallocationTx(tx, {
    tradeId: data.trade.id,
    newLandedCost: result.amountAfter,
    actorUserId: identity.actorUserId,
    revisionId: revision.id,
  });
  const version = await completeRevisionTx(
    tx,
    data,
    revision.id,
    result.amountAfter,
    result.vouchers,
    identity,
    "line_edit",
    {
      historicalAdjustment: true,
      requestFingerprint: fingerprint,
      supplierAdjustmentReference: reference,
      changedLines: updates.length,
      releasedCredit,
      ...(articleCorrections.length ? { articleCorrections } : {}),
      ...(prepared ? { costAdjustment: prepared.evidence } : {}),
    }
  );
  const fresh = await loadTradeTx(tx, data.trade.id, false);
  await assertHistoricalReceiptAccountingTx(tx, fresh, input.postingDate);
  return { tradeId: input.tradeId, revisionId: revision.id, version, landedCost: result.amountAfter, replayed: false };
}

/** HTTP entry: exact trade authorization and a transaction-bound demo grant.
 * The original purchase and adjustment chain is checked again inside the lock. */
export async function editCommittedHistoricalLinkedTrade(
  input: Omit<HistoricalLineAdjustmentInput, "postingDate"> & { postingDate?: string },
  identity: EditIdentity
) {
  const trade = await assertTradeAccess(input.tradeId, identity);
  return withTradeScope(identity, [trade.sourceCompanyId, trade.destinationCompanyId], () =>
    db.transaction((tx) =>
      withCommittedHistoricalLifecycleTx(tx, trade, identity, "goods-adjustment", async () => {
        const [previous] = await tx
          .select({ postingDate: intercompanyTradeRevisions.postingDate })
          .from(intercompanyTradeRevisions)
          .where(
            and(
              eq(intercompanyTradeRevisions.tradeId, trade.id),
              eq(intercompanyTradeRevisions.requestKey, input.requestKey)
            )
          )
          .limit(1);
        const postingDate =
          input.postingDate ?? previous?.postingDate ?? (await companyBusinessDate(trade.sourceCompanyId, tx));
        return rehearseHistoricalLinkedTradeEditTx(tx, { ...input, postingDate }, identity, trade);
      })
    )
  );
}
