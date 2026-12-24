import { productionOtwTarget } from "../historical-receipt/propertiesProductionCutoverApproval";
import {
  assertAdditionalCarrierFreightRevision,
  assertInitialFreightRevision,
  assertLockedFreightRevision,
} from "./lockedFreightRevision";
import { assertFreightCreditorTx } from "../historicalFreightReallocation";
import { db } from "../../../db";
import {
  withCommittedHistoricalLifecycleTx,
  hasCommittedHistoricalLifecycleAuthority,
} from "../historical-receipt/committedHistoricalLifecycleAuthority";
import { assertHistoricalReceiptAccountingTx } from "../historical-receipt/historicalReceiptAccounting";
import { assertTradeAccess, withTradeScope } from "../tradeSync";
import { and, eq, sql } from "drizzle-orm";
import { intercompanyTradeRevisions } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { sumMoney } from "../../../lib/money";
import {
  beginRevisionTx,
  completeRevisionTx,
  requireUnreceived,
  type EditIdentity,
  type TradeData,
  loadTradeTx,
  rejectEdit,
  validateRequestKey,
} from "../tradeSync";
import { IMPORT_LOCK } from "../tradeSyncLoadTradeTx";
import { cents, fullPoCost } from "../payment-core/tradeRevisionMath";
import { releaseEditOverallocationTx } from "../payment-core/paymentAllocationCore";
import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import {
  applyHistoricalEditCostsTx,
  assertHistoricalAdjustmentOpenTx,
  buildHistoricalLineUpdatesTx,
  prepareHistoricalEditCostTx,
  writeHistoricalLineUpdatesTx,
} from "./historicalLinkedTradeEditSteps";
import {
  assertEachLinkOnce,
  assertFreightPayerChange,
  assertHistoricalEditAuthority,
  assertHistoricalEditRequest,
  assertUnchangedHistoricalTrade,
  historicalEditFingerprint,
  replayedHistoricalEdit,
  type HistoricalLineAdjustmentInput,
} from "./historicalLinkedTradeEditRequest";

export type { HistoricalLineAdjustmentInput };

async function historicalEditScope(
  tx: DbTransaction,
  input: HistoricalLineAdjustmentInput,
  identity: EditIdentity,
  trade: TradeData["trade"]
) {
  assertHistoricalEditAuthority(tx, identity, trade);
  validateRequestKey(input.requestKey);
  assertHistoricalEditRequest(input, identity, trade);
  // A disposable rehearsal authorizes the same verified company pair that the
  // committed lifecycle grant sets, so paired article and freight evidence
  // (stored in both companies) is checked under the same database scope.
  const initialFreight = hasCommittedHistoricalLifecycleAuthority(tx, trade.id, "initial-freight");
  const lockedFreight = hasCommittedHistoricalLifecycleAuthority(tx, trade.id, "locked-freight");
  const additionalFreight = hasCommittedHistoricalLifecycleAuthority(tx, trade.id, "additional-carrier-freight");
  const freightOnly = lockedFreight || initialFreight || additionalFreight;
  if (
    freightOnly &&
    (!input.charges ||
      ((lockedFreight || additionalFreight) && input.freightPayerChange) ||
      (initialFreight && input.freightPayerChange?.creditor.payer !== "parent") ||
      input.lines.some((l) => l.replacementStockItemId !== undefined))
  )
    rejectEdit("Freight-only correction cannot replace articles or change unrelated fields");
  if (!freightOnly && !hasCommittedHistoricalLifecycleAuthority(tx, trade.id, "goods-adjustment"))
    await tx.execute(
      sql`SELECT set_config('app.authorized_company_ids',${[trade.sourceCompanyId, trade.destinationCompanyId].sort((a, b) => a - b).join(",")},true)`
    );
  return freightOnly;
}

async function prepareRevision(
  tx: DbTransaction,
  input: HistoricalLineAdjustmentInput,
  identity: EditIdentity,
  trade: TradeData["trade"],
  freightOnly: boolean
) {
  const data = await loadTradeTx(tx, input.tradeId, true, true);
  requireUnreceived(data);
  assertUnchangedHistoricalTrade(data, input.expectedVersion, trade);
  await assertHistoricalAdjustmentOpenTx(tx, data, input.postingDate, input.supplierAdjustmentReference.trim());
  assertEachLinkOnce(input.lines, data.links);
  const { changed, articleCorrections, updates } = await buildHistoricalLineUpdatesTx(tx, data, identity, input.lines);
  const goods = sumMoney(updates.map((l) => cents(l.lineTotal))),
    delta = goods.minus(cents(data.source[0].po.itemsTotal ?? "0"));
  const prepared = await prepareHistoricalEditCostTx(tx, data, input, goods.toFixed(2), trade.id);
  if (freightOnly) {
    const destinationDay = await companyBusinessDate(trade.destinationCompanyId, tx);
    if (hasCommittedHistoricalLifecycleAuthority(tx, trade.id, "initial-freight")) {
      assertInitialFreightRevision(prepared, changed, input.postingDate, destinationDay);
      if (input.postingDate !== (await companyBusinessDate(trade.sourceCompanyId, tx)))
        rejectEdit("Initial freight must be posted on both companies' current business day");
    } else if (hasCommittedHistoricalLifecycleAuthority(tx, trade.id, "additional-carrier-freight")) {
      const account = assertAdditionalCarrierFreightRevision(prepared, changed, input.postingDate, destinationDay);
      if (input.postingDate !== (await companyBusinessDate(trade.sourceCompanyId, tx)))
        rejectEdit("Additional freight must be posted on both companies' current business day");
      await assertFreightCreditorTx(tx, data.trade.id, data.trade.sourceCompanyId, account);
    } else {
      assertLockedFreightRevision(prepared?.plan, changed, !!prepared?.payerChanged, input.postingDate, destinationDay);
    }
    await tx.execute(sql`SELECT public.erp_assert_management_date_open(${trade.destinationCompanyId},${input.postingDate}::date),
      public.erp_assert_management_date_open(${trade.sourceCompanyId},${input.postingDate}::date)`);
  }
  if (!changed && !prepared?.plan.changed.length && !prepared?.payerChanged)
    rejectEdit("No historical article, quantity, rate, charge or freight creditor changed");
  const next = prepared ? cents(prepared.plan.landed) : fullPoCost(data.destination.po).plus(delta);
  if (!goods.gt(0) || !next.gt(0)) rejectEdit("Revised goods and landed cost must remain positive");
  return { data, next, articleCorrections, updates, delta, prepared };
}

/** Production accepts only a validated locked freight or initial carrier freight revision. */
export async function rehearseHistoricalLinkedTradeEditTx(
  tx: DbTransaction,
  input: HistoricalLineAdjustmentInput,
  identity: EditIdentity,
  trade: TradeData["trade"]
) {
  const freightOnly = await historicalEditScope(tx, input, identity, trade);
  const reference = input.supplierAdjustmentReference.trim(),
    documentEvidence = input.documentEvidence.trim();
  assertFreightPayerChange(input.freightPayerChange);
  const fingerprint = historicalEditFingerprint(input, reference, documentEvidence);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${IMPORT_LOCK},${trade.sourceCompanyId})`);
  const [duplicate] = await tx
    .select()
    .from(intercompanyTradeRevisions)
    .where(eq(intercompanyTradeRevisions.requestKey, input.requestKey));
  if (duplicate) return replayedHistoricalEdit(duplicate, input, fingerprint);
  const { data, next, articleCorrections, updates, delta, prepared } = await prepareRevision(
    tx,
    input,
    identity,
    trade,
    freightOnly
  );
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
  if (!freightOnly) await writeHistoricalLineUpdatesTx(tx, data, updates);
  const result = await applyHistoricalEditCostsTx(tx, data, prepared, {
    revisionId: revision.id,
    postingDate: input.postingDate,
    reason: input.reason.trim(),
    identity,
    delta,
    documentEvidence,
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
      changedLines: freightOnly ? 0 : updates.length,
      releasedCredit,
      ...(articleCorrections.length ? { articleCorrections } : {}),
      ...(prepared ? { costAdjustment: prepared.evidence } : {}),
    }
  );
  const fresh = await loadTradeTx(tx, data.trade.id, false);
  await assertHistoricalReceiptAccountingTx(tx, fresh, input.postingDate);
  return { tradeId: input.tradeId, revisionId: revision.id, version, landedCost: result.amountAfter, replayed: false };
}

/** HTTP entry: use the verified original database and a transaction-bound operation.
 * The original purchase and adjustment chain is checked again inside the lock. */
export async function editCommittedHistoricalLinkedTrade(
  input: Omit<HistoricalLineAdjustmentInput, "postingDate"> & { postingDate?: string },
  identity: EditIdentity
) {
  const trade = await assertTradeAccess(input.tradeId, identity);
  const initialFreight = input.freightPayerChange?.creditor.payer === "parent" && !!input.charges;
  if (input.additionalCarrierFreight && input.freightPayerChange)
    rejectEdit("An additional carrier charge cannot change the creditor");
  const operation = input.additionalCarrierFreight
    ? "additional-carrier-freight"
    : initialFreight
      ? "initial-freight"
      : productionOtwTarget()
        ? "locked-freight"
        : "goods-adjustment";
  return withTradeScope(identity, [trade.sourceCompanyId, trade.destinationCompanyId], () =>
    db.transaction((tx) =>
      withCommittedHistoricalLifecycleTx(tx, trade, identity, operation, async () => {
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
          input.postingDate ??
          previous?.postingDate ??
          (await companyBusinessDate(
            operation === "locked-freight" ||
              operation === "initial-freight" ||
              operation === "additional-carrier-freight"
              ? trade.destinationCompanyId
              : trade.sourceCompanyId,
            tx
          ));
        return rehearseHistoricalLinkedTradeEditTx(tx, { ...input, postingDate }, identity, trade);
      })
    )
  );
}
