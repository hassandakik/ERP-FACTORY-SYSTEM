import { planSupplierCharges, writeSupplierCharges } from "./trade-sync/supplierCharges";
import { validatedTradeLines } from "./linkedTradeLines";
import { resolveLinkedProductPair } from "./trade-sync/resolveLinkedProductPair";
import { auditDigest } from "./cutoverAuditJson";
import type Decimal from "decimal.js";
import { eq } from "drizzle-orm";
import { intercompanyTradeRevisions, poLineItems } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { MoneyDecimal, sumMoney } from "../../lib/money";
import { cents, fullPoCost, lineTotal } from "./payment-core/tradeRevisionMath";
import { releaseEditOverallocationTx } from "./payment-core/paymentAllocationCore";
import {
  loadTradeTx,
  postingDay,
  rejectEdit,
  validateRequestKey,
  withTradeScope,
  type EditIdentity,
  type LinkedTradeEditInput,
  type TradeData,
} from "./tradeSyncLoadTradeTx";
import { applyCostDeltasTx } from "./tradeSyncApplyCostDeltasTx";
import { assertTradeAccess } from "./tradeSyncHelpers";
import { beginRevisionTx, completeRevisionTx } from "./completeRevisionTx";
import { lockCompany } from "../../lib/companyLocks";
export { beginRevisionTx, completeRevisionTx } from "./completeRevisionTx";
export { assertTradeAccess, requireUnreceived, getTradeDetail } from "./tradeSyncHelpers";
export {
  IntercompanyEditError,
  isNettedIntercompanyTradeTx,
  loadTradeTx,
  postingDay,
  rejectEdit,
  validateRequestKey,
  withTradeScope,
} from "./tradeSyncLoadTradeTx";
export type { EditIdentity, LinkedLineEdit, LinkedTradeEditInput, TradeData } from "./tradeSyncLoadTradeTx";
export { applyCostDeltasTx } from "./tradeSyncApplyCostDeltasTx";
type LinkedProductReplacement = {
  lineLinkId: number;
  sourceId: number;
  destId: number;
  sourceBeforeId: number | null;
  destBeforeId: number | null;
  sourceAfterId: number;
  destAfterId: number;
  sourceBeforeName: string;
  destBeforeName: string;
  newName: string;
};
type LinkedLineUpdate = {
  sourceId: number;
  destId: number;
  quantity: string;
  rate: string;
  lineTotal: string;
  itemName: string;
};
/** Line prices can be edited from either involved company, with a mandatory version check. */
export async function editLinkedTrade(input: LinkedTradeEditInput, identity: EditIdentity) {
  const trade = await assertTradeAccess(input.tradeId, identity);
  validateTradeEdit(input);
  const replacementRequested = input.lines.some((line) => line.replacementStockItemId !== undefined);
  const replacementFingerprint = replacementRequested || input.supplierCharges ? auditDigest(input) : null;
  return withTradeScope(identity, [trade.sourceCompanyId, trade.destinationCompanyId], () =>
    db.transaction(async (tx) => {
      await lockCompany(tx, "linkedTrade", trade.sourceCompanyId);
      const [duplicate] = await tx
        .select()
        .from(intercompanyTradeRevisions)
        .where(eq(intercompanyTradeRevisions.requestKey, input.requestKey));
      if (duplicate) {
        validateReplayedEdit(duplicate, input, replacementFingerprint);
        return {
          tradeId: input.tradeId,
          revisionId: duplicate.id,
          version: duplicate.revisionNumber,
          landedCost: duplicate.amountAfter,
          replayed: true,
        };
      }
      const data = await loadTradeTx(tx, input.tradeId);
      const lookup = validatedTradeLines(data, input);
      const goodsByPo = new Map<number, Decimal>();
      const productReplacements: LinkedProductReplacement[] = [];
      const updates: LinkedLineUpdate[] = [];
      let changed = false;
      for (const edited of input.lines) {
        const { paired, a, c } = lookup(edited);
        let replacementName = edited.itemName.trim();
        if (edited.replacementStockItemId !== undefined) {
          const pair = await resolveLinkedProductPair(
            tx,
            data,
            identity,
            a.stockItemId,
            c.stockItemId,
            edited.replacementStockItemId
          );
          replacementName = pair.source.name;
          productReplacements.push({
            lineLinkId: paired.id,
            sourceId: a.id,
            destId: c.id,
            sourceBeforeId: a.stockItemId,
            destBeforeId: c.stockItemId,
            sourceAfterId: pair.source.id,
            destAfterId: pair.destination.id,
            sourceBeforeName: a.itemName,
            destBeforeName: c.itemName,
            newName: replacementName,
          });
          changed = true;
        }
        const total = buildTotal(edited);
        const row = {
          sourceId: a.id,
          destId: c.id,
          quantity: String(edited.quantity),
          rate: cents(edited.rate).toFixed(2),
          lineTotal: total.toFixed(2),
          itemName: replacementName,
        };
        updates.push(row);
        goodsByPo.set(a.poId, (goodsByPo.get(a.poId) ?? new MoneyDecimal(0)).plus(total));
        if (lineChanged(a, row)) changed = true;
      }
      const { chargePlan, next, poDeltas } = planCosts(data, input, goodsByPo, changed);
      const revision = await loadRevision({
        tx,
        data,
        input,
        identity,
        next,
        updates,
        replacementRequested,
        productReplacements,
        replacementFingerprint,
      });
      await writeSupplierCharges(tx, data, chargePlan);
      await writeLinkedLines(tx, updates, productReplacements);
      const result = await applyCostDeltasTx(tx, data, {
        revisionId: revision.id,
        postingDate: input.postingDate,
        reason: input.reason,
        actorUserId: identity.actorUserId,
        chargeEvidenceReference: chargePlan?.reference,
        poDeltas,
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
        { changedLines: updates.length, releasedCredit, ...(replacementRequested ? { productReplacements } : {}) }
      );
      return {
        tradeId: input.tradeId,
        revisionId: revision.id,
        version,
        landedCost: result.amountAfter,
        replayed: false,
      };
    })
  );
}

async function loadRevision({
  tx,
  data,
  input,
  identity,
  next,
  updates,
  replacementRequested,
  productReplacements,
  replacementFingerprint,
}: {
  tx: DbTransaction;
  data: TradeData;
  input: LinkedTradeEditInput;
  identity: EditIdentity;
  next: Decimal;
  updates: LinkedLineUpdate[];
  replacementRequested: boolean;
  productReplacements: LinkedProductReplacement[];
  replacementFingerprint: string | null;
}) {
  return await beginRevisionTx(tx, data, {
    expectedVersion: input.expectedVersion,
    requestKey: input.requestKey,
    kind: "line_edit",
    actorUserId: identity.actorUserId,
    initiatingCompanyId: identity.initiatingCompanyId,
    postingDate: input.postingDate,
    amountAfter: next.toFixed(2),
    reason: input.reason.trim(),
    evidence: {
      lines: updates,
      ...(replacementRequested ? { productReplacements } : {}),
      ...(input.supplierCharges ? { supplierCharges: input.supplierCharges } : {}),
      replacementFingerprint,
    },
  });
}

function buildTotal(edited: import("./tradeSyncLoadTradeTx").LinkedLineEdit) {
  return ((): Decimal => {
    try {
      return lineTotal(edited.quantity, edited.rate);
    } catch (e) {
      return rejectEdit(String(e), "IC_EDIT_INPUT", 422);
    }
  })();
}

function validateTradeEdit(input: LinkedTradeEditInput) {
  postingDay(input.postingDate);
  validateRequestKey(input.requestKey);
  if (
    !Number.isSafeInteger(input.expectedVersion) ||
    input.expectedVersion < 1 ||
    !input.reason?.trim() ||
    input.reason.length > 1000 ||
    !Array.isArray(input.lines) ||
    input.lines.length === 0 ||
    input.lines.length > 3000
  ) {
    rejectEdit("Complete linked lines, an expected version and a reason are required", "IC_EDIT_INPUT", 422);
  }
}

function lineChanged(a: TradeData["source"][number]["lines"][number], row: LinkedLineUpdate) {
  return (
    !new MoneyDecimal(String(a.quantity)).eq(new MoneyDecimal(row.quantity)) ||
    cents(a.rate).toFixed(2) !== row.rate ||
    a.itemName !== row.itemName ||
    cents(a.lineTotal).toFixed(2) !== row.lineTotal
  );
}

function validateReplayedEdit(
  duplicate: typeof intercompanyTradeRevisions.$inferSelect,
  input: LinkedTradeEditInput,
  replacementFingerprint: string | null
) {
  if (
    duplicate.tradeId !== input.tradeId ||
    duplicate.kind !== "line_edit" ||
    duplicate.state !== "completed" ||
    (duplicate.evidence as { historicalAdjustment?: boolean }).historicalAdjustment
  ) {
    rejectEdit("Request key was used for another edit", "IC_EDIT_REPLAY");
  }
  const saved = (duplicate.evidence as { replacementFingerprint?: string | null }).replacementFingerprint ?? null;
  if (saved !== replacementFingerprint) rejectEdit("Request key was used for another product change", "IC_EDIT_REPLAY");
}

async function writeLinkedLines(
  tx: DbTransaction,
  updates: LinkedLineUpdate[],
  productReplacements: LinkedProductReplacement[]
) {
  const replacementsBySource = new Map(productReplacements.map((p) => [p.sourceId, p]));
  for (const line of updates) {
    const patch = { quantity: line.quantity, rate: line.rate, lineTotal: line.lineTotal, itemName: line.itemName };
    const replacement = replacementsBySource.get(line.sourceId);
    await tx
      .update(poLineItems)
      .set({ ...patch, ...(replacement ? { stockItemId: replacement.sourceAfterId } : {}) })
      .where(eq(poLineItems.id, line.sourceId));
    await tx
      .update(poLineItems)
      .set({ ...patch, ...(replacement ? { stockItemId: replacement.destAfterId } : {}) })
      .where(eq(poLineItems.id, line.destId));
  }
}

function planCosts(data: TradeData, input: LinkedTradeEditInput, goodsByPo: Map<number, Decimal>, changed: boolean) {
  const chargePlan = planSupplierCharges(data, input.supplierCharges);
  if (!changed && !chargePlan) rejectEdit("No purchase-order values changed", "IC_EDIT_NO_CHANGE", 422);
  const poDeltas = data.source.map((g) => ({
    poId: g.po.id,
    goods: (goodsByPo.get(g.po.id) ?? new MoneyDecimal(0)).minus(cents(g.po.itemsTotal ?? "0")),
    charge: chargePlan?.delta ?? new MoneyDecimal(0),
    supplierCorrection: !!chargePlan,
  }));
  const next = fullPoCost(data.destination.po).plus(sumMoney(poDeltas.map((d) => d.goods.plus(d.charge))));
  if (!next.gt(0)) rejectEdit("A linked PO cannot have non-positive landed cost");
  return { chargePlan, next, poDeltas };
}
