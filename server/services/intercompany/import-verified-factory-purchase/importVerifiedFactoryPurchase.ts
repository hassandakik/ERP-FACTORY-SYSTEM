import { and, eq, inArray, or, like, sql } from "drizzle-orm";
import {
  accountingPostingRequests,
  companies,
  containers,
  containerCharges,
  importLogs,
  ledgerAccounts,
  poLineItems,
  purchaseOrders,
  stockItems,
  vouchers,
} from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import type { DbTransaction } from "../../../db";
import { postErpVoucherTx } from "../../accounting/erp-voucher-posting/erpVoucherPosting";
import { syncPurchaseOrderGitTx } from "../../accounting/perpetualInventory/stockReceipts";
import { assertPostingLedgerLeavesTx } from "../../accounting/postableLedgerAccountPolicy";
import {
  withVerifiedFactoryOriginForEnrollment,
  type VerifiedFactoryOriginInput,
} from "./verifiedFactoryPurchasingOrigin";
import {
  canonicalFactoryTripPayloadFingerprint,
  completeFactoryTripPoReceipt,
  FactoryTripPoReceiptError,
  reserveVerifiedFactoryTripPoReceiptTx,
  type VerifiedFactoryExport,
} from "../../../routes/import/factoryDispatchPoImportReceipt";
import {
  planAtomicFactoryInvoice,
  validateVerifiedFactoryPostingDate,
} from "../../../routes/import/atomicFactoryInvoicePlan";
import { defined } from "@shared/defined";

export type VerifiedFactoryPurchaseInput = VerifiedFactoryOriginInput & {
  supplierId: number;
  fileHash: string;
  fileName: string;
  importDate: string;
};
function hold(message: string): never {
  throw new FactoryTripPoReceiptError("FD_PO_ATOMIC_IMPORT_HELD", message);
}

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
  if (
    typeof input.fileHash !== "string" ||
    !/^[0-9a-f]{64}$/i.test(input.fileHash) ||
    typeof input.fileName !== "string" ||
    !input.fileName.trim()
  )
    return hold("Verified Factory import requires the original file hash and name");
  const [company] = await tx.select().from(companies).where(eq(companies.id, companyId)).for("share");
  if (!company?.active || company.companyType !== "erp" || company.baseCurrency !== "USD")
    return hold("Verified USD ERP company is unavailable");
  // A concurrent inventory-basis activation cannot change the accounting basis during import.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('gl_inventory_cutover'),${companyId})`);
  const [supplier] = await tx
    .select()
    .from(companyScopedSuppliers)
    .where(and(eq(companyScopedSuppliers.companyId, companyId), eq(companyScopedSuppliers.id, input.supplierId)))
    .for("update");
  if (!supplier?.active || supplier.deletedAt || supplier.code !== input.supplier.code)
    return hold("Verified local Factory supplier changed");
  const stock = await tx
    .select()
    .from(stockItems)
    .where(
      and(
        eq(stockItems.companyId, companyId),
        inArray(
          stockItems.id,
          m.lines.map((l) => l.stockItemId)
        )
      )
    )
    .orderBy(stockItems.id)
    .for("share");
  if (
    stock.length !== m.lines.length ||
    stock.some((s) => !s.active || s.deletedAt) ||
    m.lines.some((l) => !names.get(l.articleCode))
  )
    return hold("Verified Factory stock mapping or original descriptions changed");

  // Never reuse an orphan purchase voucher/import log or a legacy identity.
  const [oldLog] = await tx
    .select({ id: importLogs.id })
    .from(importLogs)
    .where(eq(importLogs.fileHash, input.fileHash))
    .limit(1);
  if (oldLog) return hold("The Factory workbook already has an ERP import log");
  const [oldMarker] = await tx
    .select({ id: accountingPostingRequests.id })
    .from(accountingPostingRequests)
    .where(
      and(
        eq(accountingPostingRequests.companyId, companyId),
        or(
          and(
            eq(accountingPostingRequests.sourceType, "po-import"),
            eq(accountingPostingRequests.sourceId, companyId + ":" + identity.poNumber + ":purchase")
          ),
          and(
            eq(accountingPostingRequests.sourceType, "properties-verified-factory-import"),
            eq(accountingPostingRequests.sourceId, identity.containerNumber)
          )
        )
      )
    )
    .limit(1);
  const legacyPrefix = "PO-" + identity.poNumber + "-";
  const [oldVoucher] = await tx
    .select({ id: vouchers.id })
    .from(vouchers)
    .where(and(eq(vouchers.companyId, companyId), like(vouchers.voucherNumber, legacyPrefix + "%")))
    .limit(1);
  if (oldMarker || oldVoucher)
    return hold("Existing Factory purchase voucher evidence requires reconciliation, not another posting");

  // The exact PURCHASES code is required by the existing perpetual inventory
  // GIT projection. Never select an ambiguous or archived account by name.
  const accounts = await tx
    .select()
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        or(eq(ledgerAccounts.code, "PURCHASES"), eq(ledgerAccounts.name, "Purchases"))
      )
    )
    .orderBy(ledgerAccounts.id)
    .for("update");
  let purchases = accounts.find((a) => a.code === "PURCHASES");
  if (accounts.length > 1 || (!purchases && accounts.length))
    return hold("Ambiguous Purchases account; review its mapping");
  if (!purchases) {
    const [created] = await tx
      .insert(ledgerAccounts)
      .values({
        companyId,
        code: "PURCHASES",
        name: "Purchases",
        accountType: "Expense",
        subType: "Direct Expense",
        openingBalance: "0.00",
        openingBalanceSide: "Dr",
        active: true,
      })
      .returning();
    purchases = created;
  }
  if (!purchases?.active || purchases.deletedAt || purchases.accountType !== "Expense")
    return hold("Local Purchases account is unavailable");
  await assertPostingLedgerLeavesTx(tx, companyId, [purchases.id]);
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
  const [physical] = await tx
    .insert(containers)
    .values({
      companyId,
      containerNumber: identity.containerNumber,
      supplierId: supplier.id,
      status: "OTW",
      importDate: date,
      itemsTotal: plan.goodsTotal,
      chargesTotal: plan.chargesTotal,
      grandTotal: plan.invoiceTotal,
    })
    .returning();
  if (!physical) return hold("Factory container was not created");
  const description = "Factory PO " + identity.poNumber + " - Container " + identity.containerNumber;
  const purchase = await postErpVoucherTx(tx, {
    companyId,
    voucherType: "Purchase",
    voucherDate: date,
    description,
    source: { type: "properties-verified-factory-import", id: identity.containerNumber },
    actor: { userId: input.userId, username: input.username, reason: "Verified local Factory invoice" },
    lines: [
      { ledgerAccountId: purchases.id, debit: plan.invoiceTotal, narration: description },
      { supplierId: supplier.id, credit: plan.invoiceTotal, narration: description },
    ],
  });
  if (purchase.replayed) return hold("Factory payable already exists; reconcile its original receipt");
  const [po] = await tx
    .insert(purchaseOrders)
    .values({
      companyId,
      containerId: physical.id,
      supplierId: supplier.id,
      voucherId: purchase.voucher.id,
      poNumber: identity.poNumber,
      currency: "USD",
      status: "Open",
      itemsTotal: plan.goodsTotal,
      ...m.charges,
      otherCharges: "0.00",
      chargesEdited: plan.chargeRows.length > 0,
      freightPaidBy: "supplier",
      freightParentAccountId: null,
      freightOwnAccountId: null,
    })
    .returning();
  if (!po) return hold("Factory purchase order was not created");
  const lines = await tx
    .insert(poLineItems)
    .values(
      m.lines.map((l) => ({
        poId: po.id,
        stockItemId: l.stockItemId,
        itemName: defined(names.get(l.articleCode), "verified article name"),
        quantity: String(l.quantity),
        rate: l.rate,
        lineTotal: l.lineTotal,
      }))
    )
    .returning({ id: poLineItems.id });
  if (lines.length !== m.lines.length) return hold("Factory purchase line insert was incomplete");
  if (plan.chargeRows.length)
    await tx.insert(containerCharges).values(plan.chargeRows.map((c) => ({ ...c, containerId: physical.id })));
  // Preserve the existing accounting-basis behavior (periodic vs GIT) without
  // posting an extra external supplier credit or any Properties parent journal.
  await syncPurchaseOrderGitTx(tx, companyId, po.id);
  const [log] = await tx
    .insert(importLogs)
    .values({
      fileName: input.fileName,
      fileHash: input.fileHash,
      rowCount: m.lines.length,
      containerId: physical.id,
      status: "Success",
    })
    .returning({ id: importLogs.id });
  if (!log) return hold("Factory import log was not created");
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
