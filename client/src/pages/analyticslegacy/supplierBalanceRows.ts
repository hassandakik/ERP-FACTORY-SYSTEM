import { isZeroBalance } from "@/pages/suppliers/supplierDirectoryRows";

// Supplier Analytics uses the existing supplier read models. Never combine
// broker settlement pools or linked-supplier exposure with posted GL balances.
export interface SupplierBalanceRow {
  id: number;
  name: string;
  balance: number | null;
  statementBalance: number | null;
}

type ErpSupplierBalance = { id: number; legalName: string; balance: number | string | null };
type FactorySupplierBalance = {
  id: number;
  name: string;
  totalValue: string | number | null;
  usdEquivalentBalance?: string | number | null;
};

function numericBalance(value: string | number | null | undefined): number | null {
  if (value == null || (typeof value === "string" && value.trim() === "")) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function erpSupplierBalanceRows(suppliers: ErpSupplierBalance[]): SupplierBalanceRow[] {
  return suppliers
    .map((supplier) => ({
      id: supplier.id,
      name: supplier.legalName,
      balance: numericBalance(supplier.balance),
      statementBalance: null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
}

export function factorySupplierBalanceRows(suppliers: FactorySupplierBalance[]): SupplierBalanceRow[] {
  return suppliers
    .map((supplier) => ({
      id: supplier.id,
      name: supplier.name,
      balance: numericBalance(supplier.totalValue),
      statementBalance: numericBalance(supplier.usdEquivalentBalance),
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
}

/** Leaves out balances that show as $0.00; an unavailable balance is not zero and stays listed. */
export function withoutZeroBalances(rows: SupplierBalanceRow[]): SupplierBalanceRow[] {
  return rows.filter((row) => !isZeroBalance(row.balance));
}

/** All posted supplier balances, Cr positive; an unavailable balance is not zero. */
export function supplierBalanceTotal(rows: SupplierBalanceRow[]): number | null {
  let cents = 0;
  for (const row of rows) {
    if (row.balance === null) return null;
    cents += Math.sign(row.balance) * Math.round(Math.abs(row.balance) * 100);
  }
  return cents / 100;
}
