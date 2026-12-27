import { db } from "../../../../db";
import { vouchers, factorySupplierPayments } from "@shared/schema";
import { and, eq, sql } from "drizzle-orm";
import { retireVouchersTx } from "../../../accounting/voucher-retirement/voucherRetirement";
import { removeDaybookEntriesForSource } from "../../daybook-source-integrity/daybookSourceIntegrity";
import { writeDaybookEntry } from "../../helpers/factoryRecordHelpers";
import { toMoney } from "../../../../lib/money";
import type { VoucherRetirementActor } from "../../../accounting/voucher-retirement/voucherRetirementHelpers";

interface DeleteFactorySupplierPaymentInput {
  id: number;
  companyId: number;
  spDelSupplier: { name: string } | null;
  payment: { amount: string; currencyCode: string; date: string };
  retirementActor: VoucherRetirementActor;
  clientDate: string;
}

export function deleteFactorySupplierPayment({
  id,
  companyId,
  spDelSupplier,
  payment,
  retirementActor,
  clientDate,
}: DeleteFactorySupplierPaymentInput) {
  return db.transaction(async (tx) => {
    // Hard-delete the auto-generated Payment voucher and its entries for this payment
    const payVoucherPattern = `FACTORY-PAY-${id}-%`;
    const payVouchers = await tx
      .select({ id: vouchers.id })
      .from(vouchers)
      .where(and(eq(vouchers.companyId, companyId), sql`${vouchers.voucherNumber} LIKE ${payVoucherPattern}`));
    if (payVouchers.length > 0) {
      const vIds = payVouchers.map((v) => v.id);
      // Wave 16 (A): retired (soft delete with lines, audited here), not hard-deleted.
      await retireVouchersTx(tx, {
        companyId,
        voucherIds: vIds,
        reason: "factory-supplier-payment-delete",
        actor: retirementActor,
      });
    }
    // Remove the original SUPPLIER_PAYMENT daybook entry (including legacy rows
    // written before referenceTable was populated).
    await removeDaybookEntriesForSource(tx, {
      companyId,
      referenceTable: "factory_supplier_payments",
      referenceId: id,
      txTypes: ["SUPPLIER_PAYMENT"],
    });
    await tx
      .delete(factorySupplierPayments)
      .where(and(eq(factorySupplierPayments.id, id), eq(factorySupplierPayments.companyId, companyId)));
    await writeDaybookEntry(tx, {
      companyId,
      txDate: clientDate,
      txType: "SUPPLIER_PAYMENT_DELETE",
      description: `Supplier payment deleted: ${spDelSupplier?.name || "Unknown"} – ${toMoney(payment.amount).toFixed(2)} ${payment.currencyCode} (dated ${payment.date})`,
    });
  });
}
