import { db } from "../../db";
import { postFactoryVoucherTx } from "../factory/factory-voucher-posting/factoryVoucherPosting";
import { purchaseOrders } from "@shared/schema";
import { eq } from "drizzle-orm";

interface BackfillPoImportInput {
  po: { poNumber: string; id: number; itemsTotal: string | null; supplierId: number };
  container: { containerNumber: string; importDate: string };
  companyId: number;
  backfillSupplier: { legalName: string } | null | undefined;
  purchasesAccount: { id: number };
}

export function backfillPoImport({
  po,
  container,
  companyId,
  backfillSupplier,
  purchasesAccount,
}: BackfillPoImportInput) {
  return db.transaction(async (tx) => {
    // Phase 22 (C): through the engine, engine-numbered (was
    // PO-{po}-BACKFILL-{Date.now()}, read nowhere), same posting identity.
    // Dr Purchases (expense) / Cr the supplier (payable).
    const narration = `PO ${po.poNumber} - Container ${container.containerNumber} (Backfilled)`;
    const { voucher: created } = await postFactoryVoucherTx(tx, {
      companyId,
      voucherType: "Purchase",
      voucherDate: container.importDate,
      description: `${container.containerNumber} ${backfillSupplier?.legalName || "Unknown Supplier"}`,
      sourceModule: "ERP",
      source: {
        sourceType: "po-import-backfill",
        sourceId: `${companyId}:${po.id}`,
        phase: "purchase",
      },
      lines: [
        { ledgerAccountId: purchasesAccount.id, debit: po.itemsTotal || "0", narration },
        { supplierId: po.supplierId, credit: po.itemsTotal || "0", narration },
      ],
    });
    // The PO's voucher link commits with the voucher (wave 7).
    await tx.update(purchaseOrders).set({ voucherId: created.id }).where(eq(purchaseOrders.id, po.id));
  });
}
