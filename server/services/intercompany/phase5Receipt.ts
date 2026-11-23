/** Phase 5: receive linked goods into the destination ERP, never into Properties stock. */
import {
  intercompanyAuditEvents,
  intercompanyDestinationReceiptItems,
  intercompanyDestinationReceipts,
} from "@shared/schema";
import { db } from "../../db";
import { receiveInventoryAtValue } from "../../inventoryHelper";
import { postErpVoucherTx } from "../accounting/erpVoucherPosting";
import { createDatabaseStockMovementAdapter } from "../inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../inventory/stockMovementIntegrityService";
import { cents } from "./tradeRevisionMath";
import { rejectEdit, type EditIdentity, withTradeScope } from "./tradeSync";
import { receiveLinkedTradeStep1, type ReceiveIntercompanyTradeInput } from "./receiveLinkedTradeStep1";
export { receiptFingerprint, type ReceiveIntercompanyTradeInput } from "./receiveLinkedTradeStep1";
import { receiveLinkedTradeStep2 } from "./receiveLinkedTradeStep2";
export { exactDestinationReceiptPlan, type Phase5ReceivedStockLine } from "./receiveLinkedTradeStep2";

export async function receiveLinkedTrade(input: ReceiveIntercompanyTradeInput, actor: EditIdentity) {
  const step1Result = await receiveLinkedTradeStep1(input, actor);
  const { fingerprint, trade } = step1Result;
  return withTradeScope(actor, [trade.sourceCompanyId, trade.destinationCompanyId], () =>
    db.transaction(async (tx) => {
      const step2Result = await receiveLinkedTradeStep2({ trade, fingerprint }, tx, input);
      if (step2Result.done) return step2Result.value;
      const { data, account, rows } = step2Result;
      const value = cents(data.imported.confirmedLandedCost ?? "0").toFixed(2);
      const voucher = await postErpVoucherTx(tx, {
        companyId: data.trade.destinationCompanyId,
        voucherType: "Journal",
        voucherDate: input.postingDate,
        sourceModule: "INTERCOMPANY_CONTAINER",
        description: "Receive canonical linked container " + data.physical.containerNumber + " into ERP stock",
        source: { type: "ic-phase5-destination-receipt", id: data.trade.id },
        actor: { userId: actor.actorUserId, reason: input.reason.trim() },
        lines: [
          { ledgerAccountId: account.id, debit: value, narration: "Confirmed inventory received" },
          {
            ledgerAccountId: data.policy.destinationGitAccountId!,
            credit: value,
            narration: "Release same goods from GIT",
          },
        ],
      });
      const [receipt] = await tx
        .insert(intercompanyDestinationReceipts)
        .values({
          tradeId: data.trade.id,
          relationshipId: data.trade.relationshipId,
          destinationCompanyId: data.trade.destinationCompanyId,
          locationId: input.locationId,
          inventoryAccountId: account.id,
          gitAccountId: data.policy.destinationGitAccountId!,
          receiptVoucherId: voucher.voucher.id,
          requestKey: input.requestKey,
          requestFingerprint: fingerprint,
          postingDate: input.postingDate,
          landedCost: value,
          arrivalEvidence: input.arrivalEvidence.trim(),
          reason: input.reason.trim(),
          actorUserId: actor.actorUserId,
        })
        .returning();
      const adapter = createDatabaseStockMovementAdapter();
      const occurredAt = input.postingDate + "T12:00:00.000Z";
      for (const row of rows) {
        const received = await receiveInventoryAtValue(tx, {
          locationId: input.locationId,
          stockItemId: row.stockItemId,
          quantity: row.quantity,
          value: row.value,
          companyId: data.trade.destinationCompanyId,
          sourceVoucherType: "intercompany-destination-receipt",
          sourceVoucherId: voucher.voucher.id,
        });
        if (!cents(received.valueDelta).eq(cents(row.value)) || !cents(received.shortageSettlementVariance).isZero()) {
          rejectEdit(
            "Receipt inventory value differs from the verified GIT cost; transaction rolled back",
            "IC_RECEIPT_STOCK_VARIANCE"
          );
        }
        const movement = await postStockMovementTx(
          tx,
          {
            companyId: data.trade.destinationCompanyId,
            stockItemId: row.stockItemId,
            kind: "receipt",
            quantity: row.quantity,
            unitCost: cents(row.value).div(row.quantity).toFixed(6),
            toLocationId: input.locationId,
            occurredAt,
            source: {
              sourceType: "intercompany-destination-receipt",
              sourceId: String(data.trade.id),
              idempotencyKey: "ic-destination-receipt:" + data.trade.id + ":" + row.stockItemId,
            },
            actor: { userId: actor.actorUserId, reason: input.reason.trim() },
            allowNegativeStock: false,
          },
          adapter
        );
        if (!cents(movement.value).eq(cents(row.value))) {
          rejectEdit(
            "Canonical stock movement value does not match actual ERP inventory receipt",
            "IC_RECEIPT_CANONICAL_VALUE"
          );
        }
        if (movement.idempotent || movement.movements.length !== 1) {
          rejectEdit("Duplicated or incomplete canonical destination stock receipt", "IC_RECEIPT_REPLAY");
        }
        await tx.insert(intercompanyDestinationReceiptItems).values({
          receiptId: receipt.id,
          stockItemId: row.stockItemId,
          quantity: row.quantity,
          landedValue: row.value,
          valueMoved: cents(received.valueDelta).toFixed(2),
          canonicalMovementId: movement.movements[0].id,
        });
      }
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
          voucherId: voucher.voucher.id,
          landedCost: value,
          receivedLines: rows,
          noPropertiesStockCreated: true,
          noCashOrSupplierVoucherPosted: true,
          arrivalEvidence: input.arrivalEvidence.trim(),
        },
      });
      return { receiptId: receipt.id, tradeId: data.trade.id, landedCost: value, replayed: false };
    })
  );
}
