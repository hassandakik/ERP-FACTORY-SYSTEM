import { and, eq, inArray, or, like, sql } from "drizzle-orm";
import {
  accountingPostingRequests,
  companies,
  containers,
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
import { assertPostingLedgerLeavesTx } from "../../accounting/postableLedgerAccountPolicy";
import type { VerifiedFactoryOriginInput } from "./verifiedFactoryPurchasingOrigin";
import {
  FactoryTripPoReceiptError,
  type VerifiedFactoryExport,
} from "../../../routes/import/factoryDispatchPoImportReceipt";
import type { planAtomicFactoryInvoice } from "../../../routes/import/atomicFactoryInvoicePlan";
import { defined } from "@shared/defined";

export type VerifiedFactoryPurchaseInput = VerifiedFactoryOriginInput & {
  supplierId: number;
  fileHash: string;
  fileName: string;
  importDate: string;
};
type Manifest = VerifiedFactoryExport["manifest"];
type FactoryInvoicePlan = ReturnType<typeof planAtomicFactoryInvoice>;
export function hold(message: string): never {
  throw new FactoryTripPoReceiptError("FD_PO_ATOMIC_IMPORT_HELD", message);
}

export function assertVerifiedFactoryFile(input: VerifiedFactoryPurchaseInput) {
  if (
    typeof input.fileHash !== "string" ||
    !/^[0-9a-f]{64}$/i.test(input.fileHash) ||
    typeof input.fileName !== "string" ||
    !input.fileName.trim()
  )
    hold("Verified Factory import requires the original file hash and name");
}

/** Locks the company, its inventory basis, the supplier and mapped stock. */
export async function lockVerifiedFactoryPartiesTx(
  tx: DbTransaction,
  input: VerifiedFactoryPurchaseInput,
  m: Manifest,
  names: ReadonlyMap<string, string>
) {
  const companyId = input.erpCompanyId;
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
  return supplier;
}

export async function assertNoPriorFactoryImportTx(tx: DbTransaction, input: VerifiedFactoryPurchaseInput) {
  const companyId = input.erpCompanyId;
  const { identity } = input;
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
}

export async function localPurchasesAccountTx(tx: DbTransaction, companyId: number) {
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
  return purchases;
}

export async function insertFactoryContainerTx(
  tx: DbTransaction,
  input: VerifiedFactoryPurchaseInput,
  supplierId: number,
  plan: FactoryInvoicePlan,
  date: string
) {
  const companyId = input.erpCompanyId;
  const { identity } = input;
  const [physical] = await tx
    .insert(containers)
    .values({
      companyId,
      containerNumber: identity.containerNumber,
      supplierId,
      status: "OTW",
      importDate: date,
      itemsTotal: plan.goodsTotal,
      chargesTotal: plan.chargesTotal,
      grandTotal: plan.invoiceTotal,
    })
    .returning();
  if (!physical) return hold("Factory container was not created");
  return physical;
}

export async function insertFactoryPurchaseOrderTx(
  tx: DbTransaction,
  ctx: {
    input: VerifiedFactoryPurchaseInput;
    m: Manifest;
    plan: FactoryInvoicePlan;
    names: ReadonlyMap<string, string>;
    ids: { containerId: number; supplierId: number; voucherId: number };
  }
) {
  const { input, m, plan, names, ids } = ctx;
  const companyId = input.erpCompanyId;
  const { identity } = input;
  const [po] = await tx
    .insert(purchaseOrders)
    .values({
      companyId,
      containerId: ids.containerId,
      supplierId: ids.supplierId,
      voucherId: ids.voucherId,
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
  return po;
}

export async function insertFactoryImportLogTx(
  tx: DbTransaction,
  input: VerifiedFactoryPurchaseInput,
  rowCount: number,
  containerId: number
) {
  const [log] = await tx
    .insert(importLogs)
    .values({
      fileName: input.fileName,
      fileHash: input.fileHash,
      rowCount,
      containerId,
      status: "Success",
    })
    .returning({ id: importLogs.id });
  if (!log) return hold("Factory import log was not created");
  return log;
}

export async function postFactoryPurchaseVoucherTx(
  tx: DbTransaction,
  input: VerifiedFactoryPurchaseInput,
  ids: { purchasesId: number; supplierId: number; plan: FactoryInvoicePlan; date: string }
) {
  const companyId = input.erpCompanyId;
  const { identity } = input;
  const { plan, date } = ids;
  const description = "Factory PO " + identity.poNumber + " - Container " + identity.containerNumber;
  const purchase = await postErpVoucherTx(tx, {
    companyId,
    voucherType: "Purchase",
    voucherDate: date,
    description,
    source: { type: "properties-verified-factory-import", id: identity.containerNumber },
    actor: { userId: input.userId, username: input.username, reason: "Verified local Factory invoice" },
    lines: [
      { ledgerAccountId: ids.purchasesId, debit: plan.invoiceTotal, narration: description },
      { supplierId: ids.supplierId, credit: plan.invoiceTotal, narration: description },
    ],
  });
  if (purchase.replayed) hold("Factory payable already exists; reconcile its original receipt");
  return purchase;
}
