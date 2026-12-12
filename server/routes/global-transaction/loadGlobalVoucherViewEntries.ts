// Extracted from ./globalTransactionRoutes.ts
import { parseId } from "../../lib/parseId";
import type { Request } from "express";
import { db } from "../../db";
import {
  vouchers,
  voucherEntries,
  ledgerAccounts,
  salesItems,
  stockItems,
  stockTransferVouchers,
  stockTransferItems,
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
} from "../../services/parties/supplierMasterJoins";
import { eq, sql } from "drizzle-orm";
import {
  assertCompanyAccess,
  getAccessibleCompanyIds,
  getCompanyAccessContext,
} from "../../security/companyAccessBoundary";
import { toMoney } from "../../lib/money";
import type { Response } from "express";

export async function resolveGlobalCompanyScope(req: Request): Promise<{ userId: string; companyIds: number[] }> {
  const access = getCompanyAccessContext(req);
  const accessible = await getAccessibleCompanyIds(access.userId);
  return {
    userId: access.userId,
    companyIds: [...accessible].sort((left, right) => left - right),
  };
}

export async function loadGlobalVoucherViewEntries(req: Request, res: Response) {
  const { userId } = await resolveGlobalCompanyScope(req);
  const voucherId = parseId(req.params.voucherId);
  if (voucherId === null) return { done: true as const, value: res.status(400).json({ message: "Invalid id" }) };
  if (isNaN(voucherId)) return { done: true as const, value: res.status(400).json({ message: "Invalid voucher ID" }) };

  const [voucher] = await db
    .select({ id: vouchers.id, companyId: vouchers.companyId, voucherType: vouchers.voucherType })
    .from(vouchers)
    .where(eq(vouchers.id, voucherId));
  if (!voucher) return { done: true as const, value: res.status(404).json({ message: "Voucher not found" }) };
  await assertCompanyAccess(userId, voucher.companyId);

  const type = voucher.voucherType;

  // Always fetch base ledger entries (resolve all account types)
  const rawEntries = await db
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

  const entries = rawEntries.map((e) => {
    const employeeName =
      e.employeeFirst && e.employeeLast
        ? `${e.employeeFirst} ${e.employeeLast}`.trim()
        : e.employeeFirst || e.employeeLast || null;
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

  // Sales: return ledger entries + sales item rows
  if (type === "Sales" || type === "POS") {
    const items = await db
      .select({
        id: salesItems.id,
        voucherId: salesItems.voucherId,
        stockItemId: salesItems.stockItemId,
        quantity: salesItems.quantity,
        sellingPrice: salesItems.sellingPrice,
        costPrice: salesItems.costPrice,
        totalSales: salesItems.totalSales,
        profit: sql<string>`(${salesItems.totalSales}::numeric - ${salesItems.totalCost}::numeric)`,
        configuredPrice: salesItems.configuredPrice,
        stockItemName: stockItems.name,
        stockItemCode: stockItems.code,
      })
      .from(salesItems)
      .leftJoin(stockItems, eq(salesItems.stockItemId, stockItems.id))
      .where(eq(salesItems.voucherId, voucherId));

    if (items.length > 0) {
      const itemRows = items.map((item) => {
        const qty = toMoney(item.quantity).toNumber();
        const price = toMoney(item.sellingPrice).toNumber();
        const cfg = toMoney(item.configuredPrice).toNumber();
        const hassansProfit = cfg > 0 ? (price - cfg) * qty : 0;
        const hassansPercentage = cfg > 0 && cfg * qty > 0 ? (hassansProfit / (cfg * qty)) * 100 : 0;
        return {
          id: item.id,
          voucherId: item.voucherId,
          stockItemId: item.stockItemId,
          stockItemName: item.stockItemName || "Unknown Item",
          stockItemCode: item.stockItemCode || "-",
          quantity: item.quantity,
          rate: item.sellingPrice,
          sellingPrice: item.sellingPrice,
          costPrice: item.costPrice,
          totalSales: item.totalSales,
          profit: item.profit,
          hassansPrice: cfg > 0 ? cfg.toFixed(2) : null,
          hassansProfit: cfg > 0 ? hassansProfit.toFixed(2) : null,
          hassansPercentage: cfg > 0 ? hassansPercentage.toFixed(1) : null,
          debitAmount: "0",
          creditAmount: item.totalSales,
          accountName: item.stockItemName || "Unknown Item",
          isStockItem: true,
        };
      });
      return { done: true as const, value: res.json([...entries, ...itemRows]) };
    }
  }

  // Stock Transfer
  if (type === "Stock Transfer" || type === "StockTransfer" || type === "Transfer") {
    const tv = await db.query.stockTransferVouchers.findFirst({
      where: eq(stockTransferVouchers.voucherId, voucherId),
    });
    if (tv) {
      const items = await db
        .select({
          id: stockTransferItems.id,
          transferId: stockTransferItems.transferId,
          stockItemId: stockTransferItems.stockItemId,
          quantity: stockTransferItems.quantity,
          rate: stockTransferItems.rate,
          totalAmount: stockTransferItems.totalAmount,
          stockItemName: stockItems.name,
          stockItemCode: stockItems.code,
        })
        .from(stockTransferItems)
        .leftJoin(stockItems, eq(stockTransferItems.stockItemId, stockItems.id))
        .where(eq(stockTransferItems.transferId, tv.id));
      if (items.length > 0) {
        return {
          done: true as const,
          value: res.json(
            items.map((item) => ({
              id: item.id,
              voucherId: voucherId,
              stockItemId: item.stockItemId,
              stockItemName: item.stockItemName || "Unknown Item",
              stockItemCode: item.stockItemCode || "-",
              quantity: item.quantity,
              rate: item.rate,
              totalAmount: item.totalAmount,
              debitAmount: "0",
              creditAmount: item.totalAmount,
              accountName: item.stockItemName || "Unknown Item",
              isStockItem: true,
            }))
          ),
        };
      }
    }
  }
  return { done: false as const, voucherId, type, entries };
}
