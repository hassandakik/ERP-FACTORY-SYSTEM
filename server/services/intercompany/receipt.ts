import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { linkedReceiptStockEvidence } from "./linkedReceiptStockEvidence";
import { postLinkedReceiptSettlementTx } from "./receipt/linkedReceiptSettlement";
import { isHistoricalOtwTradeTx } from "./payment-core/historicalOtwProvenance";
import { withCommittedHistoricalLifecycleTx } from "./historical-receipt/committedHistoricalLifecycleAuthority";
/** Phase 5: receive linked goods into the destination ERP, never into Properties stock. */
import {
  intercompanyAuditEvents,
  intercompanyDestinationReceiptItems,
  intercompanyDestinationReceipts,
} from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { receiveInventoryAtValue } from "../../inventoryHelper";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { createDatabaseStockMovementAdapter } from "../inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../inventory/stockMovementIntegrityService";
import { cents } from "./payment-core/tradeRevisionMath";
import { exactAmount } from "./payment-core/cutoverAuditCore";
import { normalizeLinkedLocalCharges, postLinkedLocalChargesTx } from "./receipt/linkedReceiptLocalCharges";
import { rejectEdit, type EditIdentity, withTradeScope } from "./tradeSync";
import {
  loadReceivableLinkedTrade,
  validateLinkedReceiptInput,
  receiptFingerprint,
  type ReceiveIntercompanyTradeInput,
} from "./loadReceivableLinkedTrade";
export { receiptFingerprint, type ReceiveIntercompanyTradeInput } from "./loadReceivableLinkedTrade";
import { exactDestinationReceiptPlan, planLinkedTradeReceipt } from "./planLinkedTradeReceipt";
import { defined } from "@shared/defined";
export { exactDestinationReceiptPlan, type Phase5ReceivedStockLine } from "./planLinkedTradeReceipt";

export async function receiveLinkedTrade(input: ReceiveIntercompanyTradeInput, actor: EditIdentity) {
  const receivableLinkedTrade = await loadReceivableLinkedTrade(input, actor);
  const { fingerprint, trade } = receivableLinkedTrade;
  return withTradeScope(actor, [trade.sourceCompanyId, trade.destinationCompanyId], () =>
    db.transaction(async (tx) => {
      if (await isHistoricalOtwTradeTx(tx, trade.id))
        return withCommittedHistoricalLifecycleTx(tx, trade, actor, "receipt", () =>
          applyLinkedTradeReceiptTx(tx, input, actor, { trade, fingerprint }, true)
        );
      return applyLinkedTradeReceiptTx(tx, input, actor, { trade, fingerprint }, false);
    })
  );
}

/** Caller owns the disposable transaction and must roll it back. No HTTP
 * handler or ordinary receipt can enter the historical branch. */
export async function rehearseHistoricalLinkedReceiptTx(
  tx: DbTransaction,
  input: ReceiveIntercompanyTradeInput,
  actor: EditIdentity,
  trade: Awaited<ReturnType<typeof loadReceivableLinkedTrade>>["trade"]
) {
  if (process.env.NODE_ENV !== "test" || !hasRolePermission(actor.actorRole, "system.developer"))
    throw new Error("Historical receiving is restricted to disposable Developer rehearsals");
  validateLinkedReceiptInput(input);
  if (
    input.tradeId !== trade.id ||
    ![trade.sourceCompanyId, trade.destinationCompanyId].includes(actor.initiatingCompanyId)
  )
    throw new Error("Historical receipt trade/actor mismatch");
  return applyLinkedTradeReceiptTx(tx, input, actor, { trade, fingerprint: receiptFingerprint(input) }, true, true);
}

export async function applyLinkedTradeReceiptTx(
  tx: DbTransaction,
  input: ReceiveIntercompanyTradeInput,
  actor: EditIdentity,
  { trade, fingerprint }: Pick<Awaited<ReturnType<typeof loadReceivableLinkedTrade>>, "trade" | "fingerprint">,
  historicalReceiptRehearsal: boolean,
  disposableRehearsal = false
) {
  const linkedTradeReceipt = await planLinkedTradeReceipt(
    { trade, fingerprint },
    tx,
    input,
    historicalReceiptRehearsal
  );
  if (linkedTradeReceipt.done) return linkedTradeReceipt.value;
  const { data, account, rows: baseRows, accountingBasis, sourceRevision } = linkedTradeReceipt;
  await assertTransactionCompanyScope(tx, data.trade.destinationCompanyId);
  const value = cents(data.imported.confirmedLandedCost ?? "0").toFixed(2);
  const charges = normalizeLinkedLocalCharges(input.localCharges);
  const local = await postLinkedLocalChargesTx(
    tx,
    data,
    account.id,
    accountingBasis,
    input.postingDate,
    actor,
    charges,
    disposableRehearsal,
    sourceRevision
  );
  const inventoryValue = cents(value).plus(local.total).toFixed(2);
  // Allocate a single pool so separate charge sources cannot award rounding
  // pennies twice, or be included twice in the stock value.
  const rows = cents(local.total).isZero()
    ? baseRows
    : exactDestinationReceiptPlan(
        data.destination.lines,
        data.destination.po.itemsTotal ?? "0",
        inventoryValue,
        data.destination.po.discount ?? "0"
      );
  const voucher =
    accountingBasis === "git"
      ? await postErpVoucherTx(tx, {
          companyId: data.trade.destinationCompanyId,
          voucherType: "Journal",
          voucherDate: input.postingDate,
          sourceModule: "INTERCOMPANY_CONTAINER",
          description: "Receive canonical linked container " + data.physical.containerNumber + " into ERP stock",
          source: { type: "ic-phase5-destination-receipt", id: data.trade.id, revision: sourceRevision },
          actor: { userId: actor.actorUserId, reason: input.reason.trim() },
          lines: [
            { ledgerAccountId: account.id, debit: value, narration: "Confirmed inventory received" },
            {
              ledgerAccountId: defined(data.policy.destinationGitAccountId, "policy destinationGitAccountId"),
              credit: value,
              narration: "Release same goods from GIT",
            },
          ],
        })
      : null;
  if (voucher?.replayed)
    rejectEdit("Receipt voucher exists without its matching receipt evidence", "IC_RECEIPT_REPLAY");
  const [receipt] = await tx
    .insert(intercompanyDestinationReceipts)
    .values({
      tradeId: data.trade.id,
      relationshipId: data.trade.relationshipId,
      destinationCompanyId: data.trade.destinationCompanyId,
      locationId: input.locationId,
      inventoryAccountId: account.id,
      gitAccountId: defined(data.policy.destinationGitAccountId, "policy destinationGitAccountId"),
      receiptVoucherId: voucher?.voucher.id ?? null,
      accountingBasis,
      requestKey: input.requestKey,
      requestFingerprint: fingerprint,
      postingDate: input.postingDate,
      landedCost: value,
      localChargeTotal: local.total,
      localChargeVoucherId: local.voucherId,
      arrivalEvidence: input.arrivalEvidence.trim(),
      reason: input.reason.trim(),
      actorUserId: actor.actorUserId,
    })
    .returning();
  const {stockEvidence,settlements}=await receiveLinkedStockTx(tx,input,actor,{
    rows, trade:data.trade, receiptId:receipt.id, voucherId:voucher?.voucher.id,sourceRevision
  });
  const settlement =
    input.allowStockVariance === true
      ? await postLinkedReceiptSettlementTx(tx, {
          companyId: data.trade.destinationCompanyId,
          receiptId: receipt.id,
          tradeId: data.trade.id,
          inventoryAccountId: account.id,
          locationId: input.locationId,
          postingDate: input.postingDate,
          containerNumber: data.physical.containerNumber,
          accountingBasis,
          actorUserId: actor.actorUserId,
          reason: input.reason.trim(),
          rows: settlements,
        })
      : null;
  await tx.insert(intercompanyAuditEvents).values({
    eventKey: "ic-destination-stock-received:" + receipt.id,
    relationshipId: data.trade.relationshipId,
    sourceCompanyId: data.trade.sourceCompanyId,
    actorUserId: actor.actorUserId,
    eventType: "intercompany-destination-stock-received",
    sourceReference: data.physical.containerNumber,
    payload: {
      tradeId: data.trade.id,
      destinationCompanyId: data.trade.destinationCompanyId,
      canonicalContainerId: data.physical.id,
      locationId: input.locationId,
      voucherId: voucher?.voucher.id ?? null,
      accountingBasis,
      landedCost: value,
      localChargeTotal: local.total,
      localChargeVoucherId: local.voucherId,
      localChargeVoucherIds: local.vouchers.map((v) => v.voucherId),
      localCharges: charges,
      inventoryValue,
      receivedLines: rows,
      landedChargeAllocation: "per-bale-v1",
      stockEvidenceVersion: settlement ? "linked-receipt-stock-v2" : "linked-receipt-stock-v1",
      ...(settlement
        ? {
            stockVarianceOverride: true,
            stockVarianceSettlement: settlement,
            netInventoryValue: settlement.netInventoryValue,
          }
        : {}),
      stockEvidence,
      noPropertiesStockCreated: true,
      noCashOrSupplierVoucherPosted: charges.length === 0,
      noAdditionalSupplierLiabilityCreated: true,
      arrivalEvidence: input.arrivalEvidence.trim(),
    },
  });
  return {
    receiptId: receipt.id,
    tradeId: data.trade.id,
    landedCost: value,
    localChargeTotal: local.total,
    inventoryValue,
    replayed: false,
  };
}


type ReceiptPlan=Extract<Awaited<ReturnType<typeof planLinkedTradeReceipt>>,{done:false}>;
async function receiveLinkedStockTx(
  tx: DbTransaction,
  input: ReceiveIntercompanyTradeInput,
  actor: EditIdentity,
  {
    rows,
    trade,
    receiptId,
    voucherId,
    sourceRevision,
  }: {
    rows: ReceiptPlan["rows"];
    trade: ReceiptPlan["data"]["trade"];
    receiptId: number;
    voucherId: number | undefined;
    sourceRevision: ReceiptPlan["sourceRevision"];
  }
) {
  const adapter = createDatabaseStockMovementAdapter();
  const occurredAt = input.postingDate + "T12:00:00.000Z";
  const stockEvidence: ReturnType<typeof linkedReceiptStockEvidence>[] = [];
  const settlements: {
    stockItemId: number;
    quantity: string;
    grossValue: string;
    valueDelta: string;
    cogsVariance: string;
  }[] = [];
  for (const row of rows) {
    const received = await receiveInventoryAtValue(tx, {
      locationId: input.locationId,
      stockItemId: row.stockItemId,
      quantity: row.quantity,
      value: row.value,
      companyId: trade.destinationCompanyId,
      sourceVoucherType: "intercompany-destination-receipt",
      captureExactReceiptImage: true,
      ...(voucherId !== undefined ? { sourceVoucherId: voucherId } : {}),
    });
    const valueDelta = cents(received.valueDelta);
    const variance = cents(received.shortageSettlementVariance);
    if (!valueDelta.plus(variance).eq(cents(row.value))) {
      rejectEdit("Receipt and shortage settlement do not conserve landed cost", "IC_RECEIPT_STOCK_VARIANCE");
    }
    if (input.allowStockVariance !== true && (!valueDelta.eq(cents(row.value)) || !variance.isZero())) {
      rejectEdit(
        "Receipt inventory value differs from the verified GIT cost; transaction rolled back",
        "IC_RECEIPT_STOCK_VARIANCE"
      );
    }
    settlements.push({
      stockItemId: row.stockItemId,
      quantity: row.quantity,
      grossValue: row.value,
      valueDelta: valueDelta.toFixed(2),
      cogsVariance: variance.toFixed(2),
    });
    const movement = await postStockMovementTx(
      tx,
      {
        companyId: trade.destinationCompanyId,
        stockItemId: row.stockItemId,
        kind: "receipt",
        quantity: row.quantity,
        unitCost: cents(row.value).div(row.quantity).toFixed(6),
        toLocationId: input.locationId,
        occurredAt,
        source: {
          sourceType: "intercompany-destination-receipt",
          sourceId: String(trade.id),
          idempotencyKey:
            "ic-destination-receipt:" + trade.id + ":" + row.stockItemId + (sourceRevision ? ":" + sourceRevision : ""),
        },
        actor: { userId: actor.actorUserId, reason: input.reason.trim() },
        allowNegativeStock: false,
      },
      adapter
    );
    if (!cents(movement.value).eq(cents(row.value))) {
      rejectEdit(
        "Canonical stock movement value does not match gross ERP landed receipt",
        "IC_RECEIPT_CANONICAL_VALUE"
      );
    }
    if (movement.idempotent || movement.movements.length !== 1) {
      rejectEdit("Duplicated or incomplete canonical destination stock receipt", "IC_RECEIPT_REPLAY");
    }
    stockEvidence.push(
      linkedReceiptStockEvidence({
        companyId: trade.destinationCompanyId,
        receiptId,
        locationId: input.locationId,
        stockItemId: row.stockItemId,
        movementId: movement.movements[0].id,
        receivedQuantity: exactAmount(row.quantity).toFixed(3),
        receivedValue: valueDelta.toFixed(2),
        image: received.exactReceiptImage,
        ...(input.allowStockVariance === true
          ? { settlement: { grossValue: cents(row.value).toFixed(2), cogsVariance: variance.toFixed(2) } }
          : {}),
      })
    );
    await tx.insert(intercompanyDestinationReceiptItems).values({
      receiptId,
      stockItemId: row.stockItemId,
      quantity: row.quantity,
      landedValue: row.value,
      // The immutable receipt item represents the gross canonical movement.
      // Approved shortage settlement is a distinct valued adjustment, with
      // exact net change and COGS evidence recorded below in the same transaction.
      valueMoved: cents(row.value).toFixed(2),
      canonicalMovementId: movement.movements[0].id,
    });
  }

  return { stockEvidence, settlements };
}
