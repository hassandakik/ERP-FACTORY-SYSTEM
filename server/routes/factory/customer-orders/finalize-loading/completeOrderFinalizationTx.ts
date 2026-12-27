// Extracted from ./finalize.ts
import type { Request } from "express";
import {
  customerOrders,
  customerOrderLines,
  customerOrderBales,
  customerOrderCharges,
  customers,
  vouchers,
} from "@shared/schema";
import { eq, and, sql, isNull } from "drizzle-orm";
import { customerLedgerAccountTx } from "../../../../services/accounting/perpetualInventory/customerLedgerAccount";
import { syncFactoryInvoiceTx } from "../../../../services/accounting/perpetualInventory/factoryInvoice";
import { toMoney } from "../../../../lib/money";
import { editPostedFactoryVoucherTx } from "../../../../services/factory/factoryVoucherCorrection";
import {
  finalizedChargeVoucherNumber,
  postOrderChargeVoucherTx,
  preChargeVoucherNumber,
} from "../../../../services/factory/customer-orders/shared/orderChargeLedger";
import type { DbTransaction } from "../../../../db";
import type { prepareOrderInvoiceTx } from "./prepareOrderInvoiceTx";
import { defined } from "@shared/defined";
import { updateLinesOfVoucherTx } from "../../../../services/accounting/voucher-entry-writes/voucherEntryWrites";

export async function completeOrderFinalizationTx(
  {
    order,
    invoiceNumber,
    today,
  }: Pick<Awaited<ReturnType<typeof prepareOrderInvoiceTx>>, "order" | "invoiceNumber" | "today">,
  tx: DbTransaction,
  orderId: number,
  companyId: number,
  req: Request
) {
  // Create journal entries for charges that have a ledgerAccountId.
  // If a PRE-voucher was already created when the charge was added in PENDING/VERIFIED
  // state, rename it to the invoice-based number and update its description.
  // Otherwise create a new voucher. This prevents double-counting.
  const chargesForJournal = await tx
    .select()
    .from(customerOrderCharges)
    .where(and(eq(customerOrderCharges.orderId, orderId), sql`${customerOrderCharges.ledgerAccountId} IS NOT NULL`));

  if (chargesForJournal.length > 0) {
    // New charge vouchers no longer post before finalization. Make sure
    // the customer's ledger exists here even if no pre-voucher prepared it.
    const customerLedgerId = await customerLedgerAccountTx(tx, companyId, order.customerId);
    for (const charge of chargesForJournal) {
      const chargeAmountDecimal = toMoney(charge.amount);
      if (chargeAmountDecimal.lte(0)) continue;

      // Phase 22 (C): deterministic per charge (was Date.now()).
      const invoiceVoucherNumber = finalizedChargeVoucherNumber(invoiceNumber, charge.id);
      const chargeDesc = order.containerNumber
        ? `${charge.name} for offloaded container - ${order.containerNumber}`
        : `${charge.name} - ${invoiceNumber}`;

      // Check for a PRE-voucher created when the charge was saved in pending/verified state
      const preVoucherNumber = preChargeVoucherNumber(orderId, charge.id);
      const [preVoucher] = await tx
        .select({ id: vouchers.id })
        .from(vouchers)
        .where(
          and(
            eq(vouchers.companyId, companyId),
            eq(vouchers.voucherNumber, preVoucherNumber),
            isNull(vouchers.deletedAt)
          )
        );

      if (preVoucher) {
        // Rename the PRE-voucher — same entries already exist, just update the
        // reference and date. Phase 22 (C), G4: an audited edit of a posted
        // voucher, refused (409) when it lies in a closed period.
        await editPostedFactoryVoucherTx(
          tx,
          {
            companyId,
            voucherIds: [preVoucher.id],
            reason: "factory-order-finalize-charge-rename",
            newVoucherDate: today,
            actor: { userId: req.session.userId, username: req.session.username },
          },
          async () => {
            await tx
              .update(vouchers)
              .set({ voucherNumber: invoiceVoucherNumber, voucherDate: today, description: chargeDesc })
              .where(eq(vouchers.id, preVoucher.id));
            await updateLinesOfVoucherTx(tx, preVoucher.id, { narration: chargeDesc });
          }
        );
        // Phase 6: ensure the charge.voucherId FK points at the renamed voucher
        // (it should already, from the PRE-create stamp, but stay defensive for legacy data)
        await tx
          .update(customerOrderCharges)
          .set({ voucherId: preVoucher.id })
          .where(eq(customerOrderCharges.id, charge.id));
      } else {
        // No PRE-voucher — charge was added before this feature or on a DRAFT order.
        // Dr Customer Account (charge billed to customer) / Cr Charge Account,
        // through the engine with the charge's posting identity.
        await postOrderChargeVoucherTx(tx, {
          companyId,
          chargeId: charge.id,
          voucherNumber: invoiceVoucherNumber,
          voucherDate: today,
          description: chargeDesc,
          customerId: order.customerId,
          customerLedgerAccountId: customerLedgerId,
          chargeLedgerAccountId: defined(charge.ledgerAccountId, "charge ledger account"),
          amount: chargeAmountDecimal,
        });
      }
    }
  }

  // Perpetual inventory (wave 8.4): the invoice journal follows the order.
  await syncFactoryInvoiceTx(tx, companyId, orderId);

  const [finalOrder] = await tx
    .select({
      id: customerOrders.id,
      companyId: customerOrders.companyId,
      customerId: customerOrders.customerId,
      invoiceNumber: customerOrders.invoiceNumber,
      orderDate: customerOrders.orderDate,
      proformaIdUsed: customerOrders.proformaIdUsed,
      status: customerOrders.status,
      subtotalBales: customerOrders.subtotalBales,
      freightAmount: customerOrders.freightAmount,
      otherChargesTotal: customerOrders.otherChargesTotal,
      grandTotal: customerOrders.grandTotal,
      totalQtyBales: customerOrders.totalQtyBales,
      createdAt: customerOrders.createdAt,
      updatedAt: customerOrders.updatedAt,
      customerName: customers.legalName,
    })
    .from(customerOrders)
    .leftJoin(customers, eq(customerOrders.customerId, customers.id))
    .where(eq(customerOrders.id, orderId));

  const finalLines = await tx.select().from(customerOrderLines).where(eq(customerOrderLines.orderId, orderId));
  const finalBales = await tx.select().from(customerOrderBales).where(eq(customerOrderBales.orderId, orderId));
  const finalCharges = await tx.select().from(customerOrderCharges).where(eq(customerOrderCharges.orderId, orderId));

  return { ...finalOrder, lines: finalLines, bales: finalBales, charges: finalCharges };
}
