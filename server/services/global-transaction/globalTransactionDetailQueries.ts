import {
  effectivePurchaseItemsTotal,
  effectivePurchaseDocumentCharges,
  effectivePoLineQuantity,
  effectivePoLineTotal,
  effectivePoLineExists,
} from "../intercompany/effectiveAmendmentPoFields";
// Extracted from server/routes/global-transaction/globalTransactionRoutes.ts (voucher detail and view-entry queries).
import { db } from "../../db";
import {
  vouchers,
  voucherEntries,
  ledgerAccounts,
  companies,
  stockItems,
  stockAdjustmentVouchers,
  stockAdjustmentItems,
  purchaseOrders,
  poLineItems,
  suppliers,
  containers,
  customers,
  bankAccounts,
  employees,
  fixedAssets,
} from "../../../shared/schema";
import {
  erpSupplierMaster,
  erpSupplierMasterJoin,
  factorySupplierMaster,
  factorySupplierMasterJoin,
} from "../parties/supplierMasterJoins";
import { and, eq } from "drizzle-orm";
import { toMoney } from "../../lib/money";

export async function findVoucherDetailHeader(voucherId: number) {
  const [voucher] = await db
    .select({
      id: vouchers.id,
      companyId: vouchers.companyId,
      companyName: companies.name,
      voucherNumber: vouchers.voucherNumber,
      voucherType: vouchers.voucherType,
      voucherDate: vouchers.voucherDate,
      totalAmount: vouchers.totalAmount,
      currency: vouchers.currency,
      optional: vouchers.optional,
      description: vouchers.description,
    })
    .from(vouchers)
    .innerJoin(companies, eq(companies.id, vouchers.companyId))
    .where(eq(vouchers.id, voucherId));
  return voucher;
}

function entryEmployeeName(e: { employeeFirst: string | null; employeeLast: string | null }) {
  return e.employeeFirst && e.employeeLast
    ? `${e.employeeFirst} ${e.employeeLast}`.trim()
    : e.employeeFirst || e.employeeLast || null;
}

/** Voucher entries with the counterparty name resolved into accountName. */
export async function loadVoucherDetailEntries(voucherId: number) {
  const entriesRaw = await db
    .select({
      id: voucherEntries.id,
      ledgerAccountId: voucherEntries.ledgerAccountId,
      bankAccountId: voucherEntries.bankAccountId,
      fixedAssetId: voucherEntries.fixedAssetId,
      supplierId: voucherEntries.supplierId,
      employeeId: voucherEntries.employeeId,
      factorySupplierId: voucherEntries.factorySupplierId,
      customerId: voucherEntries.customerId,
      ledgerName: ledgerAccounts.name,
      bankName: bankAccounts.name,
      fixedAssetName: fixedAssets.name,
      supplierName: erpSupplierMaster.displayName,
      employeeFirst: employees.firstName,
      employeeLast: employees.lastName,
      factorySupplierName: factorySupplierMaster.displayName,
      customerName: customers.legalName,
      debitAmount: voucherEntries.debitAmount,
      creditAmount: voucherEntries.creditAmount,
      narration: voucherEntries.narration,
    })
    .from(voucherEntries)
    .leftJoin(ledgerAccounts, eq(ledgerAccounts.id, voucherEntries.ledgerAccountId))
    .leftJoin(bankAccounts, eq(bankAccounts.id, voucherEntries.bankAccountId))
    .leftJoin(fixedAssets, eq(fixedAssets.id, voucherEntries.fixedAssetId))
    .leftJoin(erpSupplierMaster, erpSupplierMasterJoin)
    .leftJoin(employees, eq(employees.id, voucherEntries.employeeId))
    .leftJoin(factorySupplierMaster, factorySupplierMasterJoin)
    .leftJoin(customers, eq(customers.id, voucherEntries.customerId))
    .where(eq(voucherEntries.voucherId, voucherId))
    .orderBy(voucherEntries.id);

  return entriesRaw.map((e) => {
    const employeeName = entryEmployeeName(e);
    return {
      ...e,
      accountName:
        e.ledgerName ||
        e.bankName ||
        e.fixedAssetName ||
        e.supplierName ||
        employeeName ||
        e.factorySupplierName ||
        e.customerName ||
        null,
    };
  });
}

function selectAdjustmentItems(adjustmentId: number) {
  return db
    .select({
      id: stockAdjustmentItems.id,
      adjustmentId: stockAdjustmentItems.adjustmentId,
      stockItemId: stockAdjustmentItems.stockItemId,
      quantity: stockAdjustmentItems.quantity,
      rate: stockAdjustmentItems.rate,
      totalAmount: stockAdjustmentItems.totalAmount,
      stockItemName: stockItems.name,
      stockItemCode: stockItems.code,
    })
    .from(stockAdjustmentItems)
    .leftJoin(stockItems, eq(stockAdjustmentItems.stockItemId, stockItems.id))
    .where(eq(stockAdjustmentItems.adjustmentId, adjustmentId));
}

type AdjustmentItemRow = Awaited<ReturnType<typeof selectAdjustmentItems>>[number];

function toAdjustmentViewRow(item: AdjustmentItemRow, voucherId: number, type: string) {
  const qty = toMoney(item.quantity).toNumber();
  const isProduction = type === "Production" || (type === "Mixed" && qty > 0);
  const label = type === "Mixed" ? (qty > 0 ? "Production" : "Consumption") : type;
  return {
    id: item.id,
    voucherId,
    stockItemId: item.stockItemId,
    stockItemName: item.stockItemName || "Unknown Item",
    stockItemCode: item.stockItemCode || "-",
    quantity: item.quantity,
    rate: item.rate,
    totalAmount: item.totalAmount,
    debitAmount: isProduction ? item.totalAmount : "0",
    creditAmount: isProduction ? "0" : item.totalAmount,
    accountName: item.stockItemName || "Unknown Item",
    isStockItem: true,
    adjustmentType: label,
  };
}

/**
 * Stock item rows of a Production / Consumption / Mixed voucher, or null when
 * the voucher has no adjustment or the adjustment has no items.
 */
export async function loadAdjustmentViewRows(voucherId: number, type: string) {
  const av = await db.query.stockAdjustmentVouchers.findFirst({
    where: eq(stockAdjustmentVouchers.voucherId, voucherId),
  });
  if (!av) return null;
  const items = await selectAdjustmentItems(av.id);
  if (items.length === 0) return null;
  return items.map((item) => toAdjustmentViewRow(item, voucherId, type));
}

async function findVoucherPurchaseOrder(voucherId: number) {
  const [po] = await db
    .select({
      id: purchaseOrders.id,
      poNumber: purchaseOrders.poNumber,
      supplierId: purchaseOrders.supplierId,
      containerId: purchaseOrders.containerId,
      currency: purchaseOrders.currency,
      itemsTotal: effectivePurchaseItemsTotal,
      freight: purchaseOrders.freight,
      fumigation: purchaseOrders.fumigation,
      surcharge: purchaseOrders.surcharge,
      documentCharges: effectivePurchaseDocumentCharges,
      otherCharges: purchaseOrders.otherCharges,
      discount: purchaseOrders.discount,
      status: purchaseOrders.status,
    })
    .from(purchaseOrders)
    .where(eq(purchaseOrders.voucherId, voucherId));
  return po;
}

async function loadPurchaseLineViewRows(poId: number, voucherId: number) {
  const lines = await db
    .select({
      id: poLineItems.id,
      poId: poLineItems.poId,
      stockItemId: poLineItems.stockItemId,
      itemName: poLineItems.itemName,
      quantity: effectivePoLineQuantity,
      rate: poLineItems.rate,
      lineTotal: effectivePoLineTotal,
      stockItemName: stockItems.name,
      stockItemCode: stockItems.code,
    })
    .from(poLineItems)
    .leftJoin(stockItems, eq(poLineItems.stockItemId, stockItems.id))
    .where(and(eq(poLineItems.poId, poId), effectivePoLineExists));

  return lines.map((l) => ({
    id: l.id,
    voucherId,
    isPurchaseItem: true,
    stockItemId: l.stockItemId,
    stockItemName: l.stockItemName || l.itemName,
    accountName: l.stockItemName || l.itemName,
    quantity: l.quantity,
    rate: l.rate,
    totalAmount: l.lineTotal,
    debitAmount: l.lineTotal,
    creditAmount: "0",
    isStockItem: true,
  }));
}

/**
 * Purchase view: base entries + PO line items + enriched PO header, or null
 * when no purchase order is linked to the voucher.
 */
export async function loadPurchaseViewEntries(voucherId: number, entries: readonly unknown[]) {
  const po = await findVoucherPurchaseOrder(voucherId);
  if (!po) return null;
  const [supplier] = await db
    .select({ legalName: suppliers.legalName })
    .from(suppliers)
    .where(eq(suppliers.id, po.supplierId));
  const [container] = await db
    .select({ containerNumber: containers.containerNumber })
    .from(containers)
    .where(eq(containers.id, po.containerId));

  const lineRows = await loadPurchaseLineViewRows(po.id, voucherId);

  const purchaseOrderEnriched = {
    id: po.id,
    poNumber: po.poNumber,
    supplierId: po.supplierId,
    supplierName: supplier?.legalName || "Unknown Supplier",
    containerId: po.containerId,
    containerNumber: container?.containerNumber || "",
    currency: po.currency,
    itemsTotal: po.itemsTotal,
    freight: po.freight,
    fumigation: po.fumigation,
    surcharge: po.surcharge,
    documentCharges: po.documentCharges,
    otherCharges: po.otherCharges,
    discount: po.discount,
    status: po.status,
  };

  // Combine: ledger entries + line items as a single array (mirrors /api/vouchers/:id/view-entries)
  return {
    entries: [...entries, ...lineRows],
    purchaseOrder: purchaseOrderEnriched,
    items: lineRows,
  };
}
