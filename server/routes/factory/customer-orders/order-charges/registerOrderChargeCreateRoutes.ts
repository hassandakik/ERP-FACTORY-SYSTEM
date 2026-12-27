// Extracted from ./orderChargesRoutes.ts
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";
import { sendHttpError } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { getClientDate } from "../../../../lib/dateUtils";
import type { Express, Request, Response } from "express";
import { db, type DbTransaction } from "../../../../db";
import { requireAuth } from "../../../../auth";
import {
  getOrCreateLedgerAccount,
  recalculateOrderTotals,
} from "../../../../services/factory/helpers/factoryRecordHelpers";
import { customerOrderCharges, customerOrders, customers, ledgerAccounts } from "@shared/schema";
import { eq, and, isNull } from "drizzle-orm";
import { parseMoneyInput, toMoney } from "../../../../lib/money";
import { FactoryInvoiceRateRefusalError } from "../../../../services/accounting/perpetualInventory/factoryInvoice";
import { PostingValidationError } from "../../../../services/accounting/centralPostingEngine";
import { sendVoucherCorrectionRefusal } from "../../../../services/factory/factoryVoucherCorrection";
import { closedPeriodErrorResponse } from "../../../../lib/closedPeriodError";
import {
  finalizedChargeVoucherNumber,
  lockCustomerOrderTx,
  orderHasRetailSackClaimTx,
  postOrderChargeVoucherTx,
  recalculateFinalizedOrderChargesTx,
  syncOrderTotalsTx,
} from "../../../../services/factory/customer-orders/shared/orderChargeLedger";
import { validateRequest, validatedInput } from "../../../../lib/validateRequest";
import { addChargeInput, relinkChargeVouchersInput } from "./orderChargesRoutesSchemas";
import { orderAnswer } from "../bookingInfo";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";

/**
 * Phase 22 (C): every charge route runs in one transaction — the order row is
 * locked first (DI7), the charge, the order totals, the charge voucher (engine,
 * charge posting identity), the customer balance, the daybook and the invoice
 * journal commit together or not at all (F13; the invoice journal used to be
 * synced in a second transaction after the commit).
 */
export class OrderChargeHttpError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

export async function lockOrderForChargeEditTx(tx: DbTransaction, companyId: number, orderId: number) {
  const order = await lockCustomerOrderTx(tx, companyId, orderId);
  if (!order) throw new OrderChargeHttpError(404, "Order not found");
  if (await orderHasRetailSackClaimTx(tx, companyId, orderId))
    throw new OrderChargeHttpError(
      409,
      "Retail sacks already use this order's posted cost; reverse the linked shipment before changing order charges"
    );
  return order;
}

export function chargeErrorResponse(res: Response, error: unknown, label: string) {
  if (error instanceof OrderChargeHttpError) return res.status(error.status).json({ message: error.message });
  if (sendVoucherCorrectionRefusal(res, error)) return;
  if (error instanceof FactoryInvoiceRateRefusalError) return res.status(409).json(error.body);
  const closed = closedPeriodErrorResponse(error);
  if (closed) return res.status(closed.status).json(closed.body);
  if (error instanceof PostingValidationError)
    return res.status(400).json({ message: error.message, code: error.code });
  logger.error(label, { error: error });
  return sendHttpError(res, error);
}

/** The customer's ledger account, created and linked when the customer has none. */
async function customerLedgerAccountId(companyId: number, customerId: number): Promise<number> {
  const [customer] = await db
    .select({ ledgerAccountId: customers.ledgerAccountId, legalName: customers.legalName })
    .from(customers)
    .where(eq(customers.id, customerId));
  if (customer?.ledgerAccountId) return customer.ledgerAccountId;
  const customerName = customer?.legalName || `Customer ${customerId}`;
  const accountId = await getOrCreateLedgerAccount(companyId, `CUST-${customerId}`, customerName, "Asset");
  await db.update(customers).set({ ledgerAccountId: accountId }).where(eq(customers.id, customerId));
  return accountId;
}

/** Reports how many charges were linked and which could not be matched to a ledger account. */
function sendRelinkOutcome(res: Response, outcome: { linked: number; skipped: string[]; nothing: boolean }): void {
  if (outcome.nothing) {
    res.json({ linked: 0, message: "All charges already have ledger entries — nothing to relink." });
    return;
  }
  const { linked } = outcome;
  if (linked === 0) {
    const skippedMsg = outcome.skipped.length
      ? ` Could not auto-match: ${outcome.skipped.join(", ")}. Link a ledger account to each charge first.`
      : "";
    res.json({ linked: 0, message: `No charges could be linked.${skippedMsg}` });
    return;
  }
  const skippedMsg = outcome.skipped.length
    ? ` ${outcome.skipped.length} skipped (no matching account): ${outcome.skipped.join(", ")}.`
    : "";
  res.json({
    linked,
    message: `${linked} charge${linked !== 1 ? "s" : ""} successfully linked to the ledger.${skippedMsg}`,
  });
}

export function registerOrderChargeCreateRoutes(app: Express) {
  app.post(
    "/api/factory/customer-orders/:id/charges",
    requireAuth,
    validateRequest(addChargeInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const orderId = validatedInput(req, addChargeInput).params.id;
        const { name, amount, chargeType, ledgerAccountId } = req.body;
        if (!name || !amount) return res.status(400).json({ message: "name and amount are required" });

        const [orderPreview] = await db
          .select({ customerId: customerOrders.customerId, status: customerOrders.status })
          .from(customerOrders)
          .where(and(eq(customerOrders.id, orderId), eq(customerOrders.companyId, companyId)));
        if (!orderPreview) return res.status(404).json({ message: "Order not found" });
        // Charge vouchers are only posted on FINALIZED invoices. Non-finalized
        // order charges remain operational amounts until the customer is billed.
        const chargeAmt = parseMoneyInput(String(amount)) ?? toMoney(0);
        const resolvedLedgerAccountId = ledgerAccountId ? parseInt(String(ledgerAccountId)) : null;
        // Master data first (its own commit): the customer's ledger account.
        const customerAccountId =
          resolvedLedgerAccountId && chargeAmt.greaterThan(0) && orderPreview.status === "FINALIZED"
            ? await customerLedgerAccountId(companyId, orderPreview.customerId)
            : null;

        const result = await db.transaction(async (tx) => {
          const order = await lockOrderForChargeEditTx(tx, companyId, orderId);

          const [newCharge] = await tx
            .insert(customerOrderCharges)
            .values({
              orderId,
              name,
              amount: String(amount),
              chargeType: chargeType || "OTHER",
              ledgerAccountId: resolvedLedgerAccountId,
            })
            .returning();

          if (order.status === "FINALIZED") await recalculateFinalizedOrderChargesTx(tx, order);
          else await recalculateOrderTotals(tx, orderId);
          const status = order.status;

          let chargeWarning: string | undefined;
          if (status === "FINALIZED") {
            // Create charge voucher (FINALIZED path). Gate: a linked ledger account and
            // an amount > 0; the invoice number falls back to ORD-{id} for old orders.
            if (newCharge && resolvedLedgerAccountId && chargeAmt.greaterThan(0) && customerAccountId) {
              const voucherRef = order.invoiceNumber || `ORD-${orderId}`;
              const postFinalizedCharge = () =>
                postOrderChargeVoucherTx(tx, {
                  companyId,
                  chargeId: newCharge.id,
                  voucherNumber: finalizedChargeVoucherNumber(voucherRef, newCharge.id),
                  voucherDate: order.orderDate || getClientDate(req),
                  description: order.containerNumber
                    ? `${name} for offloaded container - ${order.containerNumber}`
                    : `${name} - ${voucherRef}`,
                  customerId: order.customerId,
                  customerLedgerAccountId: customerAccountId,
                  chargeLedgerAccountId: resolvedLedgerAccountId,
                  amount: chargeAmt,
                });
              await postFinalizedCharge();
            } else if (newCharge && !resolvedLedgerAccountId && chargeAmt.greaterThan(0)) {
              chargeWarning =
                "Charge saved but no ledger entry was created — no ledger account was linked to this charge.";
            }
          }
          // Pending/Loading/Verified charges do not generate customer debt.
          // finalize-loading/finalize.ts creates their vouchers when the order
          // becomes FINALIZED, while preserving any historical linked PRE-vouchers.

          await syncOrderTotalsTx(tx, companyId, orderId);
          return { chargeWarning };
        });

        const [updatedOrder] = await db.select().from(customerOrders).where(eq(customerOrders.id, orderId));
        const updatedCharges = await db
          .select()
          .from(customerOrderCharges)
          .where(eq(customerOrderCharges.orderId, orderId));
        res.json(orderAnswer(req.session, { ...updatedOrder, charges: updatedCharges, warning: result.chargeWarning }));
      } catch (error: unknown) {
        chargeErrorResponse(res, error, "Error adding charge to order:");
      }
    }
  );

  // Retroactively create missing ledger vouchers for charges that were saved without one
  app.post(
    "/api/factory/customer-orders/:id/charges/relink-vouchers",
    requireAuth,
    validateRequest(relinkChargeVouchersInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const orderId = validatedInput(req, relinkChargeVouchersInput).params.id;

        const [orderPreview] = await db
          .select()
          .from(customerOrders)
          .where(and(eq(customerOrders.id, orderId), eq(customerOrders.companyId, companyId)));
        if (!orderPreview) return res.status(404).json({ message: "Order not found" });
        if (orderPreview.status !== "FINALIZED") return res.status(400).json({ message: "Order is not finalized" });

        // Auto-create and link a ledger account for the customer if one doesn't exist yet
        const customerAccountId = await customerLedgerAccountId(companyId, orderPreview.customerId);
        const allLedgerAccounts = await db
          .select({ id: ledgerAccounts.id, name: ledgerAccounts.name })
          .from(ledgerAccounts)
          .where(eq(ledgerAccounts.companyId, companyId));

        const outcome = await db.transaction(async (tx) => {
          const order = await lockOrderForChargeEditTx(tx, companyId, orderId);
          if (order.status !== "FINALIZED") throw new OrderChargeHttpError(400, "Order is not finalized");

          // Find all charges missing a voucher
          const unlinkedCharges = await tx
            .select()
            .from(customerOrderCharges)
            .where(and(eq(customerOrderCharges.orderId, orderId), isNull(customerOrderCharges.voucherId)));
          const actionableCharges = unlinkedCharges.filter((c) => toMoney(c.amount).greaterThan(0));
          if (actionableCharges.length === 0) return { linked: 0, skipped: [] as string[], nothing: true };

          // For charges without a ledgerAccountId, attempt to auto-match by name
          // (e.g. a charge named "Surcharge" matches a ledger account named "Surcharge")
          const skipped: string[] = [];
          let linked = 0;
          const voucherRef = order.invoiceNumber || `ORD-${orderId}`;
          for (const charge of actionableCharges) {
            let resolvedId = charge.ledgerAccountId ?? null;
            const chargeName = charge.name;
            if (!resolvedId && chargeName) {
              const match = allLedgerAccounts.find(
                (a) => a.name.trim().toLowerCase() === chargeName.trim().toLowerCase()
              );
              if (match) {
                resolvedId = match.id;
                // Persist the resolved account so future relinks don't need to re-match
                await tx
                  .update(customerOrderCharges)
                  .set({ ledgerAccountId: resolvedId })
                  .where(eq(customerOrderCharges.id, charge.id));
              }
            }
            if (!resolvedId) {
              skipped.push(charge.name || `#${charge.id}`);
              continue;
            }
            const postUnlinkedCharge = () =>
              postOrderChargeVoucherTx(tx, {
                companyId,
                chargeId: charge.id,
                voucherNumber: finalizedChargeVoucherNumber(voucherRef, charge.id),
                voucherDate: order.orderDate || getClientDate(req),
                description: order.containerNumber
                  ? `${charge.name} for offloaded container - ${order.containerNumber}`
                  : `${charge.name} - ${voucherRef}`,
                customerId: order.customerId,
                customerLedgerAccountId: customerAccountId,
                chargeLedgerAccountId: resolvedId,
                amount: charge.amount,
              });
            await postUnlinkedCharge();
            linked++;
          }
          if (linked > 0) await syncOrderTotalsTx(tx, companyId, orderId);
          return { linked, skipped, nothing: false };
        });

        sendRelinkOutcome(res, outcome);
      } catch (error: unknown) {
        chargeErrorResponse(res, error, "Error relinking charge vouchers:");
      }
    }
  );
}
