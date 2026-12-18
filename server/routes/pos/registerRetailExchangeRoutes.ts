import type { z } from "zod";
// Extracted from ./retailStockOpsRoutes.ts
import type Decimal from "decimal.js";
import { requireRetailLocationScope } from "./retailLocationAccess";
import type { Express } from "express";
import { and, eq } from "drizzle-orm";
import { retailPosSales, retailStockOperations } from "@shared/schema";
import { requireAuth } from "../../auth";
import { db, type DbTransaction } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import { retailExchangeInput } from "./retailStockOpsRoutesSchemas";
import { MoneyDecimal, moneyString, toMoney } from "../../lib/money";
import { isRetailManagerRole } from "./retailCheckoutPolicy";
import { currentUserId, ensureCompanyLocation, requireRetailCompany } from "./retailPosContext";
import {
  createRetailReturnInTx,
  createRetailSaleInTx,
  loadSaleResponse,
} from "../../services/retail/retail-sale/retailSaleService";
import { aggregateRetailCartItems } from "../../services/retail/retailStockMath";
import {
  postRetailRefundAccountingTx,
  refundRetailPaymentsTx,
  validateRetailShiftTx,
} from "../../services/retail/retail-financial/retailFinancialService";
import { toNumber } from "./registerRetailStockReceiptRoutes";

export function registerRetailExchangeRoutes(app: Express) {
  /**
   * Exchange: return items from an earlier sale and sell replacement items in one
   * transaction. Both sides stay separate, traceable records (a return on the
   * original sale and a new sale); nothing historical is rewritten.
   */
  app.post("/api/pos/retail/exchanges", requireAuth, validateRequest(retailExchangeInput), async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const body = validatedInput(req, retailExchangeInput).body;
      const userId = currentUserId(req);
      const scope = await requireRetailLocationScope(req, res, companyId, body.locationId);
      if (!scope) return;
      // A shift is optional, as for sales: a refund made without one stays off every
      // drawer (see validateRetailShiftTx) rather than landing on a closed shift.
      if (
        !isRetailManagerRole(scope.role) &&
        (body.refundDestination === "account" || body.returnItems.some((item) => !item.restock))
      ) {
        return res
          .status(403)
          .json({ message: "Manager approval is required to exchange damaged items without restocking" });
      }
      await ensureCompanyLocation(companyId, body.locationId);
      // Retail checkout is stock-limited for every role, including administrators.
      const canSellNegativeStock = false;

      const result = await db.transaction(async (tx) => {
        const [operation] = await tx
          .insert(retailStockOperations)
          .values({
            companyId,
            operationType: "exchange",
            idempotencyKey: body.idempotencyKey,
            referenceId: String(body.saleId),
            createdBy: userId,
            metadata: { originalSaleId: body.saleId },
          })
          .onConflictDoNothing({ target: [retailStockOperations.companyId, retailStockOperations.idempotencyKey] })
          .returning({ id: retailStockOperations.id });
        if (!operation) {
          return await replayRetailExchange(tx, companyId, body, scope.locations);
        }

        const returned = await createRetailReturnInTx(tx, {
          companyId,
          saleId: body.saleId,
          locationId: body.locationId,
          idempotencyKey: `${body.idempotencyKey}:return`.slice(0, 191),
          notes: "Exchange #" + operation.id + (body.notes ? " · " + body.notes : ""),
          items: body.returnItems,
          userId,
          metadata: { exchangeOperationId: operation.id },
        });
        // Unpaid receivable reversed vs. value actually paid back to the customer.
        // Only the latter offsets what the cashier collects for the replacement.
        let receivableReversed = new MoneyDecimal(0);
        let tenderRefund = new MoneyDecimal(0);
        if (!returned.replayed) {
          const shift = await validateRetailShiftTx(tx, {
            companyId,
            locationId: body.locationId,
            userId,
            shiftId: body.shiftId ?? null,
          });
          const refunds = await refundRetailPaymentsTx(tx, {
            companyId,
            saleId: body.saleId,
            locationId: body.locationId,
            shiftId: shift?.id ?? null,
            refundAmount: returned.refundValue,
            idempotencyKey: `${body.idempotencyKey}:return`.slice(0, 191),
            destination: body.refundDestination,
            refundAccount: { ledgerAccountId: body.refundLedgerAccountId, bankAccountId: body.refundBankAccountId },
            userId,
          });

          allocateRefunds();
          const refundPosting = await postRetailRefundAccountingTx(tx, {
            companyId,
            locationId: body.locationId,
            saleId: body.saleId,
            sourceType: "retail-pos-return",
            sourceId: String(returned.returnId),
            idempotencyKey: `retail-pos-return:${returned.returnId}`,
            refundAmount: returned.refundValue,
            refundTaxAmount: returned.refundTaxAmount,
            restoredCost: returned.costValue,
            refunds,
            userId,
            username: req.user?.username ?? null,
          });
          // Wave 17 (D): what the refund journal did not put back on Retail inventory.
          await returned.stockValue?.post({
            kind: "return",
            sourceId: returned.returnId,
            description: `Retail return #${returned.returnId} for sale #${body.saleId}`,
            actor: { userId, username: req.user?.username ?? null },
            alreadyDebited: refundPosting.costReversed ? returned.costValue : undefined,
          });

          function allocateRefunds() {
            for (const refund of refunds) {
              if (refund.method === "credit") receivableReversed = receivableReversed.plus(refund.amount);
              else tenderRefund = tenderRefund.plus(refund.amount);
            }
          }
        }

        // The new sale belongs to the original customer's same ERP ledger;
        // never allow its credit portion to be posted as an anonymous walk-in.
        const [originalSale] = await tx
          .select({ customerId: retailPosSales.customerId, customerName: retailPosSales.customerName })
          .from(retailPosSales)
          .where(and(eq(retailPosSales.companyId, companyId), eq(retailPosSales.id, body.saleId)))
          .limit(1);
        if (body.payments?.some((payment) => payment.method === "credit") && !originalSale?.customerId) {
          throw new Error("A selected customer is required for credit on a replacement sale");
        }
        const sold = await createRetailSaleInTx(tx, {
          companyId,
          locationId: body.locationId,
          idempotencyKey: `${body.idempotencyKey}:sale`.slice(0, 191),
          notes: `Exchange #${operation.id} for sale #${body.saleId}`,
          items: aggregateRetailCartItems(body.newItems),
          userId,
          username: req.user?.username ?? null,
          canSellNegativeStock,
          shiftId: body.shiftId ?? null,
          payments: body.payments,
          customer: originalSale?.customerId ? { id: originalSale.customerId, name: originalSale.customerName } : null,
        });

        const refundValue = returned.refundValue;
        await tx
          .update(retailStockOperations)
          .set({
            metadata: {
              originalSaleId: body.saleId,
              returnId: returned.returnId,
              newSaleId: sold.saleId,
              refundValue: refundValue.toFixed(),
              receivableReversed: receivableReversed.toFixed(),
              tenderRefund: tenderRefund.toFixed(),
            },
          })
          .where(eq(retailStockOperations.id, operation.id));
        await tx
          .update(retailPosSales)
          .set({ updatedAt: new Date() })
          .where(and(eq(retailPosSales.id, sold.saleId), eq(retailPosSales.companyId, companyId)));
        return {
          replayed: false,
          operationId: operation.id,
          returnId: returned.returnId,
          newSaleId: sold.saleId,
          refundValue,
          receivableReversed: receivableReversed as Decimal | null,
          tenderRefund: tenderRefund as Decimal | null,
        };
      });

      const newSale = await loadSaleResponse(companyId, result.newSaleId);
      const newTotal = toNumber(newSale?.totalAmount);
      // Money collected now excludes the replacement's on-account (credit) tender.
      const collected = (newSale?.payments ?? [])
        .filter((payment) => payment.paymentType === "payment" && payment.method !== "credit")
        .reduce((sum, payment) => sum.plus(payment.amount), new MoneyDecimal(0));
      // Exchanges recorded before the split was stored assume a full tender refund.
      const tenderRefund = result.tenderRefund ?? result.refundValue;
      res.status(result.replayed ? 200 : 201).json({
        ...result,
        newSaleTotal: newTotal,
        sale: newSale,
        refundValue: result.refundValue.toNumber(),
        receivableReversed: Number(moneyString(result.receivableReversed ?? new MoneyDecimal(0))),
        tenderRefund: Number(moneyString(tenderRefund)),
        // Net tender movement at the counter. Positive: customer pays the
        // difference. Negative: refund the difference. An unpaid receivable
        // reversal is a balance reduction, never cash handed to the customer.
        balanceDue: Number(moneyString(collected.minus(tenderRefund))),
      });
    } catch (error) {
      const message = getErrorMessage(error);
      res.status(message.includes("Insufficient stock") ? 409 : 400).json({ message });
    }
  });
}

async function replayRetailExchange(
  tx: DbTransaction,
  companyId: number,
  body: z.infer<typeof retailExchangeInput.body>,
  allowedLocations: number[] | null
) {
  const [previous] = await tx
    .select({ metadata: retailStockOperations.metadata })
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.operationType, "exchange"),
        eq(retailStockOperations.referenceId, String(body.saleId)),
        eq(retailStockOperations.idempotencyKey, body.idempotencyKey)
      )
    )
    .limit(1);
  if (!previous) throw Error("Exchange request ID already used for a different operation");
  const meta = previous.metadata;
  // Older exchanges can contain only the refund split. Where available,
  // the replacement or original sale proves the register used for this exchange.
  const replacementId = Number(meta.newSaleId ?? 0);
  const [sale] = await tx
    .select({ locationId: retailPosSales.locationId })
    .from(retailPosSales)
    .where(and(eq(retailPosSales.companyId, companyId), eq(retailPosSales.id, replacementId || body.saleId)))
    .limit(1);
  if (sale ? sale.locationId !== body.locationId : Boolean(replacementId || allowedLocations)) {
    throw Error("Exchange location must match the original exchange location");
  }
  return existingExchangeSummary(meta);
}

function existingExchangeSummary(meta: Record<string, unknown>) {
  return {
    replayed: true,
    operationId: 0,
    returnId: Number(meta.returnId ?? 0),
    newSaleId: Number(meta.newSaleId ?? 0),
    refundValue: toMoney(meta.refundValue as string | number | null | undefined),
    receivableReversed: meta.receivableReversed == null ? null : toMoney(meta.receivableReversed as string | number),
    tenderRefund: meta.tenderRefund == null ? null : toMoney(meta.tenderRefund as string | number),
  };
}
