// Extracted from ./voucher-sidebar.ts
import type Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../lib/money";
import type { handleGetAccountsVoucherSidebarStep1 } from "./handleGetAccountsVoucherSidebarStep1";

export function handleGetAccountsVoucherSidebarStep3({
  ledgerMovementRows,
  movementRows,
}: Pick<
  Extract<Awaited<ReturnType<typeof handleGetAccountsVoucherSidebarStep1>>, { done: false }>,
  "ledgerMovementRows" | "movementRows"
>) {
  // Fold the compact aggregate rows into the same balance maps used by
  // the response-building code below.
  type Movement = { debits: Decimal; credits: Decimal };
  const ZERO = new MoneyDecimal(0);
  const NO_MOVEMENT: Movement = { debits: ZERO, credits: ZERO };
  const ledgerBalances = new Map<number, Movement>();
  const bankBalances = new Map<number, Movement>();
  const assetBalances = new Map<number, Movement>();
  const supplierBalances = new Map<number, Decimal>();
  const employeeBalances = new Map<number, Movement>();
  const factorySupplierBalances = new Map<number, Decimal>();

  const addMovement = (
    target: Map<number, Movement>,
    id: number | null | undefined,
    debits: Decimal,
    credits: Decimal
  ) => {
    if (!id) return;
    const existing = target.get(id) || NO_MOVEMENT;
    target.set(id, {
      debits: existing.debits.plus(debits),
      credits: existing.credits.plus(credits),
    });
  };

  for (const row of ledgerMovementRows) {
    if (!row.ledgerAccountId) continue;
    addMovement(ledgerBalances, row.ledgerAccountId, toMoney(row.debits), toMoney(row.credits));
  }

  for (const row of movementRows) {
    const debits = toMoney(row.debits);
    const credits = toMoney(row.credits);

    addMovement(bankBalances, row.bankAccountId, debits, credits);
    addMovement(assetBalances, row.fixedAssetId, debits, credits);
    addMovement(employeeBalances, row.employeeId, debits, credits);

    if (row.supplierId) {
      const existing = supplierBalances.get(row.supplierId) || ZERO;
      supplierBalances.set(row.supplierId, existing.plus(toMoney(row.supplierNet)));
    }

    if (row.factorySupplierId) {
      const existing = factorySupplierBalances.get(row.factorySupplierId) || ZERO;
      factorySupplierBalances.set(row.factorySupplierId, existing.plus(toMoney(row.factorySupplierVoucherPaidUsd)));
    }
  }

  // Opening balance only applies in the parent company's context (see
  // isChildCompany above) — child companies start every supplier at $0 and
  // only reflect movements from this company's own vouchers.

  // Helper function to calculate signed balance (positive = Dr, negative = Cr)
  const calculateSignedBalance = (
    openingBalance: string,
    openingBalanceSide: string | null,
    debits: Decimal,
    credits: Decimal
  ) => {
    let balance = toMoney(openingBalance);

    // If opening balance has a side, convert to signed number
    if (openingBalanceSide === "Cr") {
      balance = balance.negated();
    }

    // Add net change (debits increase, credits decrease)
    return balance.plus(debits).minus(credits).toNumber();
  };
  return {
    ZERO,
    NO_MOVEMENT,
    ledgerBalances,
    bankBalances,
    assetBalances,
    supplierBalances,
    employeeBalances,
    factorySupplierBalances,
    calculateSignedBalance,
  };
}
