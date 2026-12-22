import type { Request } from "express";
import type { Customer, StockItem } from "@shared/schema";
import type { CompanyScopedSupplier } from "@shared/schema/supplierCompanyScope";
import { canSeeStockCost, type CustomFinancialField } from "@shared/customFinancialFields";

declare global {
  namespace Express {
    interface Request {
      customFinancialFields?: readonly CustomFinancialField[];
      customStrictRead?: true;
    }
  }
}

/** An allowlist, not a recursive name-based redactor. Future schema columns
 * do not automatically gain visibility for opted-in callers. */
export function projectStockItem(req: Request, row: StockItem) {
  const fields = req.customFinancialFields;
  if (!fields) return row;
  const {
    id,
    companyId,
    code,
    name,
    stockGroupId,
    gradeId,
    categoryId,
    uom,
    openingQty,
    reorderLevel,
    active,
    deletedAt,
    createdAt,
  } = row;
  return {
    id,
    companyId,
    code,
    name,
    stockGroupId,
    gradeId,
    categoryId,
    uom,
    openingQty,
    reorderLevel,
    active,
    deletedAt,
    createdAt,
    ...(canSeeStockCost(fields) ? { openingRate: row.openingRate, openingValue: row.openingValue } : {}),
    ...(fields.includes("fld_sell_price") ? { sellingPrice: row.sellingPrice } : {}),
  };
}

export function projectSupplier(req: Request, row: CompanyScopedSupplier) {
  const fields = req.customFinancialFields;
  if (!fields) return row;
  const {
    id,
    companyId,
    code,
    legalName,
    email,
    phone,
    address,
    taxId,
    paymentTerms,
    active,
    deletedAt,
    createdAt,
    stockGroupId,
  } = row;
  return {
    id,
    companyId,
    code,
    legalName,
    email,
    phone,
    address,
    taxId,
    paymentTerms,
    active,
    deletedAt,
    createdAt,
    stockGroupId,
    ...(fields.includes("fld_supplier_balance") ? { openingBalance: row.openingBalance } : {}),
  };
}

export function projectCustomer(req: Request, row: Customer) {
  const fields = req.customFinancialFields;
  if (!fields) return row;
  const { id, companyId, code, legalName, phone, active, paymentTermsDays, deletedAt, createdAt } = row;
  return {
    id,
    companyId,
    code,
    legalName,
    phone,
    active,
    paymentTermsDays,
    deletedAt,
    createdAt,
    ...(fields.includes("fld_customer_balance")
      ? {
          openingBalance: row.openingBalance,
          openingBalanceSide: row.openingBalanceSide,
          ledgerAccountId: row.ledgerAccountId,
          statementNote: row.statementNote,
        }
      : {}),
  };
}

export function projectStockItems(req: Request, rows: StockItem[]) {
  return req.customFinancialFields ? rows.map((row) => projectStockItem(req, row)) : rows;
}

export function projectStockItemPage(req: Request, data: StockItem[], page: number, pageSize: number, total: number) {
  return { data: projectStockItems(req, data), page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
}

export function stockTemplatePrice(req: Request, price: string | null) {
  return !req.customFinancialFields || req.customFinancialFields.includes("fld_sell_price")
    ? { "Selling Price": price ?? "0" }
    : {};
}

export function projectSuppliers(req: Request, rows: CompanyScopedSupplier[]) {
  return req.customFinancialFields ? rows.map((row) => projectSupplier(req, row)) : rows;
}
