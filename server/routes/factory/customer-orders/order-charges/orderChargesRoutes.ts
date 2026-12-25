import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";
import { getClientDate } from "../../../../lib/dateUtils";
import type { Express, Request, Response } from "express";
import { db, type DbTransaction } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { recalculateOrderTotals } from "../../helpers/_helpers";
import { customerOrderCharges, customerOrders, customers, vouchers } from "@shared/schema";
import { eq, and, sql, isNull } from "drizzle-orm";
import { moneyString, parseMoneyInput, toMoney } from "../../../../lib/money";
import {
  retireVouchersTx,
  sessionRetirementActor,
} from "../../../../services/accounting/voucher-retirement/voucherRetirement";
import {
  finalizedChargeVoucherNumber,
  postOrderChargeVoucherTx,
  recalculateFinalizedOrderChargesTx,
  preChargeVoucherNumber,
  setChargeVoucherAmountTx,
  syncOrderTotalsTx,
} from "../shared/orderChargeLedger";
import {
  registerOrderChargeCreateRoutes,
  lockOrderForChargeEditTx,
  OrderChargeHttpError,
  chargeErrorResponse,
} from "./registerOrderChargeCreateRoutes";
import { validateRequest, validatedInput } from "../../../../lib/validateRequest";
import { deleteChargeInput, updateChargeInput } from "./orderChargesRoutesSchemas";
import { orderAnswer } from "../bookingInfo";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";

async function existingCustomerLedgerAccountId(customerId: number): Promise<number | null> {
  const [customer] = await db
    .select({ ledgerAccountId: customers.ledgerAccountId })
    .from(customers)
    .where(eq(customers.id, customerId));
  return customer?.ledgerAccountId ?? null;
}

const editActor = (req: Request) => ({ userId: req.session.userId, username: req.session.username });

/** Charges saved before the voucher link are found by their PRE- number or their invoice number. */
async function findUnlinkedChargeVouchersTx(
  tx: DbTransaction,
  {
    invoiceNumber,
    orderId,
    chargeId,
    companyId,
  }: { invoiceNumber: string | null; orderId: number; chargeId: number; companyId: number }
) {
  let chargeVoucherIdsToDelete: number[];
  // Legacy fallback: PRE-voucher pattern + invoice-number pattern
  const legacyPatterns: string[] = [preChargeVoucherNumber(orderId, chargeId)];
  if (invoiceNumber) legacyPatterns.push(`CHARGE-${invoiceNumber}-${chargeId}-%`);
  const legacyMatches = await tx
    .select({ id: vouchers.id, voucherNumber: vouchers.voucherNumber })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        sql`(${vouchers.voucherNumber} = ${legacyPatterns[0]}${
          legacyPatterns.length > 1 ? sql` OR ${vouchers.voucherNumber} LIKE ${legacyPatterns[1]}` : sql``
        })`
      )
    );
  chargeVoucherIdsToDelete = legacyMatches.map((v) => v.id);
  return chargeVoucherIdsToDelete;
}

export function registerOrderChargesRoutes(app: Express) {
  registerOrderChargeCreateRoutes(app);

  app.patch(
    "/api/factory/customer-orders/:id/charges/:chargeId",
    requireAuth,
    validateRequest(updateChargeInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const { id: orderId, chargeId } = validatedInput(req, updateChargeInput).params;

        const { ledgerAccountId, amount, name } = req.body;
        const updateData: Record<string, unknown> = {};
        if (ledgerAccountId !== undefined)
          updateData.ledgerAccountId = ledgerAccountId ? parseInt(String(ledgerAccountId)) : null;
        // The charge and its voucher get the same cents: the float toFixed(2)
        // stored 1.005 as 1.00 while the voucher's numeric(…, 2) kept 1.01.
        const newAmountCents = amount !== undefined ? parseMoneyInput(amount) : null;
        if (amount !== undefined && !newAmountCents) return res.status(400).json({ message: "Invalid amount" });
        if (newAmountCents) updateData.amount = moneyString(newAmountCents);
        if (name !== undefined) updateData.name = name;

        if (Object.keys(updateData).length === 0) return res.status(400).json({ message: "Nothing to update" });

        await db.transaction(async (tx) => {
          const order = await lockOrderForChargeEditTx(tx, companyId, orderId);

          // Read the charge BEFORE update so we have the voucherId
          const [chargeBeforeUpdate] = await tx
            .select()
            .from(customerOrderCharges)
            .where(and(eq(customerOrderCharges.orderId, orderId), eq(customerOrderCharges.id, chargeId)));
          if (!chargeBeforeUpdate) throw new OrderChargeHttpError(404, "Charge not found");

          await tx
            .update(customerOrderCharges)
            .set(updateData)
            .where(and(eq(customerOrderCharges.orderId, orderId), eq(customerOrderCharges.id, chargeId)));

          if (order.status === "FINALIZED") await recalculateFinalizedOrderChargesTx(tx, order);
          else await recalculateOrderTotals(tx, orderId);

          // An amount change on an order with a linked voucher (FINALIZED, or a
          // PRE-voucher on PENDING_VERIFICATION / VERIFIED) is an audited edit of
          // that posted voucher, refused (409) in a closed period.
          if (
            amount !== undefined &&
            newAmountCents &&
            ["FINALIZED", "PENDING_VERIFICATION", "VERIFIED"].includes(order.status) &&
            chargeBeforeUpdate.voucherId
          ) {
            await setChargeVoucherAmountTx(tx, {
              companyId,
              voucherId: chargeBeforeUpdate.voucherId,
              amount: newAmountCents,
              actor: editActor(req),
            });
          }

          // A newly linked ledger account can create a charge voucher only
          // AFTER finalization. Pending and verified charges stay outside the
          // customer's statement and ledger until the invoice is finalized.
          const newLedgerAccountId = ledgerAccountId ? parseInt(String(ledgerAccountId)) : null;
          if (newLedgerAccountId && !chargeBeforeUpdate.voucherId && order.status === "FINALIZED") {
            const [updatedCharge] = await tx
              .select()
              .from(customerOrderCharges)
              .where(eq(customerOrderCharges.id, chargeId));
            const chargeAmt = resolveChargeAmount();
            const customerAccountId = chargeAmt.greaterThan(0)
              ? await existingCustomerLedgerAccountId(order.customerId)
              : null;
            if (customerAccountId) {
              const postRevisedCharge = () =>
                postOrderChargeVoucherTx(tx, {
                  companyId,
                  chargeId,
                  voucherNumber: finalizedChargeVoucherNumber(order.invoiceNumber || `ORD-${orderId}`, chargeId),
                  voucherDate: order.orderDate || getClientDate(req),
                  description: order.containerNumber
                    ? `${updatedCharge?.name || "Charge"} for container - ${order.containerNumber}`
                    : `${updatedCharge?.name || "Charge"} - Order #${orderId}`,
                  customerId: order.customerId,
                  customerLedgerAccountId: customerAccountId,
                  chargeLedgerAccountId: newLedgerAccountId,
                  amount: chargeAmt,
                });
              await postRevisedCharge();
            }

            function resolveChargeAmount() {
              return updatedCharge?.amount
                ? toMoney(updatedCharge.amount)
                : (parseMoneyInput(String(amount)) ?? toMoney(0));
            }
          }

          await syncOrderTotalsTx(tx, companyId, orderId);
        });

        const [updatedOrder] = await db.select().from(customerOrders).where(eq(customerOrders.id, orderId));
        const updatedCharges = await db
          .select()
          .from(customerOrderCharges)
          .where(eq(customerOrderCharges.orderId, orderId));

        res.json(orderAnswer(req.session, { ...updatedOrder, charges: updatedCharges }));
      } catch (error: unknown) {
        chargeErrorResponse(res, error, "[PATCH charge]");
      }
    }
  );

  app.delete(
    "/api/factory/customer-orders/:id/charges/:chargeId",
    requireAuth,
    validateRequest(deleteChargeInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const { id: orderId, chargeId } = validatedInput(req, deleteChargeInput).params;

        await db.transaction(async (tx) => {
          const order = await lockOrderForChargeEditTx(tx, companyId, orderId);

          // Phase 6: read FK linkage BEFORE deleting the charge so we can drop the linked voucher precisely
          const [chargeRow] = await tx
            .select({ voucherId: customerOrderCharges.voucherId })
            .from(customerOrderCharges)
            .where(and(eq(customerOrderCharges.orderId, orderId), eq(customerOrderCharges.id, chargeId)));
          if (!chargeRow) throw new OrderChargeHttpError(404, "Charge not found");
          const linkedVoucherId = chargeRow.voucherId ?? null;

          await tx
            .delete(customerOrderCharges)
            .where(and(eq(customerOrderCharges.orderId, orderId), eq(customerOrderCharges.id, chargeId)));

          if (order.status === "FINALIZED") await recalculateFinalizedOrderChargesTx(tx, order);
          else await recalculateOrderTotals(tx, orderId);

          // Phase 6: prefer FK-based delete; fall back to voucherNumber pattern for legacy unbacked rows
          let chargeVoucherIdsToDelete: number[] = [];
          if (linkedVoucherId) {
            chargeVoucherIdsToDelete.push(linkedVoucherId);
          } else {
            chargeVoucherIdsToDelete = await findUnlinkedChargeVouchersTx(tx, {
              invoiceNumber: order.invoiceNumber,
              orderId,
              chargeId,
              companyId,
            });
          }

          if (chargeVoucherIdsToDelete.length > 0) {
            // Wave 16 (A): retired with their lines (they used to be stripped), audited.
            await retireVouchersTx(tx, {
              companyId,
              voucherIds: chargeVoucherIdsToDelete,
              reason: "customer-order-charge-delete",
              actor: sessionRetirementActor(req),
            });
          }

          await syncOrderTotalsTx(tx, companyId, orderId);
        });

        const [updatedOrder] = await db.select().from(customerOrders).where(eq(customerOrders.id, orderId));
        const updatedCharges = await db
          .select()
          .from(customerOrderCharges)
          .where(eq(customerOrderCharges.orderId, orderId));

        res.json(orderAnswer(req.session, { ...updatedOrder, charges: updatedCharges }));
      } catch (error: unknown) {
        chargeErrorResponse(res, error, "Error removing charge from order:");
      }
    }
  );

  // Link a proforma to an existing unlinked LOADING order (V5 backfill support).
  // V5 guard: sets proforma_id_used and backfills customer_order_expected_lines.
  // Rules: order must be LOADING and currently unlinked (proforma_id_used IS NULL).
  //        proforma must be active and belong to the same company.
  //        customer must match if both order and proforma have a customer_id.
}
