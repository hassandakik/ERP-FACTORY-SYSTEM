import { sql } from "drizzle-orm";
import { containerCharges } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { syncPurchaseOrderGitTx } from "../../accounting/perpetualInventory/stockReceipts";
import { withVerifiedFactoryOriginForEnrollment } from "./verifiedFactoryPurchasingOrigin";
import {
  canonicalFactoryTripPayloadFingerprint,
  completeFactoryTripPoReceipt,
  reserveVerifiedFactoryTripPoReceiptTx,
  type VerifiedFactoryExport,
} from "../../../routes/import/factoryDispatchPoImportReceipt";
import {
  planAtomicFactoryInvoice,
  validateVerifiedFactoryPostingDate,
} from "../../../routes/import/atomicFactoryInvoicePlan";
import {
  assertNoPriorFactoryImportTx,
  assertVerifiedFactoryFile,
  hold,
  insertFactoryContainerTx,
  insertFactoryImportLogTx,
  insertFactoryPurchaseOrderTx,
  localPurchasesAccountTx,
  lockVerifiedFactoryPartiesTx,
  postFactoryPurchaseVoucherTx,
  type VerifiedFactoryPurchaseInput,
} from "./importVerifiedFactoryPurchaseSteps";

export type { VerifiedFactoryPurchaseInput };

/** All writes are on the caller's source-locked, serializable transaction. */
async function writeVerifiedFactoryPurchaseTx(
  tx: DbTransaction,
  input: VerifiedFactoryPurchaseInput,
  verified: VerifiedFactoryExport,
  names: ReadonlyMap<string, string>,
  effectiveDate: string
) {
  const companyId = input.erpCompanyId;
  const { identity } = input;
  const m = verified.manifest;
  let plan: ReturnType<typeof planAtomicFactoryInvoice>, date: string;
  try {
    plan = planAtomicFactoryInvoice(m);
    date = validateVerifiedFactoryPostingDate(input.importDate, effectiveDate);
  } catch (error) {
    return hold((error as Error).message);
  }
  assertVerifiedFactoryFile(input);
  const supplier = await lockVerifiedFactoryPartiesTx(tx, input, m, names);
  await assertNoPriorFactoryImportTx(tx, input);
  const purchases = await localPurchasesAccountTx(tx, companyId);
  // Reserve before financial/container writes. The trigger checks actual export
  // and actor permissions. Any failure below rolls back even the reservation.
  const receiptId = await reserveVerifiedFactoryTripPoReceiptTx(
    tx,
    {
      companyId,
      supplierId: supplier.id,
      supplierCode: supplier.code,
      identity,
      fileHash: input.fileHash,
      fileName: input.fileName,
      amount: plan.invoiceTotal,
      userId: input.userId,
    },
    canonicalFactoryTripPayloadFingerprint(identity, input.container, supplier.code),
    verified
  );
  const physical = await insertFactoryContainerTx(tx, input, supplier.id, plan, date);
  const purchase = await postFactoryPurchaseVoucherTx(tx, input, {
    purchasesId: purchases.id,
    supplierId: supplier.id,
    plan,
    date,
  });
  const po = await insertFactoryPurchaseOrderTx(tx, {
    input,
    m,
    plan,
    names,
    ids: { containerId: physical.id, supplierId: supplier.id, voucherId: purchase.voucher.id },
  });
  if (plan.chargeRows.length)
    await tx.insert(containerCharges).values(plan.chargeRows.map((c) => ({ ...c, containerId: physical.id })));
  // Preserve the existing accounting-basis behavior (periodic vs GIT) without
  // posting an extra external supplier credit or any Properties parent journal.
  await syncPurchaseOrderGitTx(tx, companyId, po.id);
  const log = await insertFactoryImportLogTx(tx, input, m.lines.length, physical.id);
  await completeFactoryTripPoReceipt(companyId, receiptId, physical.id, log.id, tx);
  // Force deferred provenance guards even inside a caller-owned savepoint.
  await tx.execute(
    sql.raw("SET CONSTRAINTS properties_factory_atomic_receipt_guard, properties_new_po_guard IMMEDIATE")
  );
  await tx.execute(
    sql.raw("SET CONSTRAINTS properties_factory_atomic_receipt_guard, properties_new_po_guard DEFERRED")
  );
  return {
    success: true as const,
    containerId: physical.id,
    containerNumber: physical.containerNumber,
    itemsCount: m.lines.length,
    grandTotal: Number(plan.invoiceTotal),
    factoryDispatchReceipt: {
      id: receiptId,
      origin: identity,
      status: "IMPORTED" as const,
      supplierId: supplier.id,
      erpSupplierInvoiceTotal: plan.invoiceTotal,
    },
  };
}
export async function importVerifiedFactoryPurchase(input: VerifiedFactoryPurchaseInput) {
  return withVerifiedFactoryOriginForEnrollment(input, (tx, verified, names, effectiveDate) =>
    writeVerifiedFactoryPurchaseTx(tx, input, verified, names, effectiveDate)
  );
}
