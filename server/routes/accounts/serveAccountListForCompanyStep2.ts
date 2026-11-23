// Extracted from ./all.ts
import { getSupplierBalanceForContext } from "../helpers/supplierBalanceHelpers";
import { openingSideOf } from "../../services/accounting/balances/ledgerBalanceEngine";
import { toMoney } from "../../lib/money";
import { splitBalanceFields } from "../factory/customers-core/customerLedgerSplit";
import type { serveAccountListForCompanyStep1 } from "./serveAccountListForCompanyStep1";

export async function serveAccountListForCompanyStep2(
  {
    engineFigures,
    ledgers,
    customerByLedger,
    balStartDate,
    displayedCustomerFigures,
    workerAdvanceTables,
    banks,
    assets,
    employees,
    employeeOpeningSides,
    suppliers,
    supplierOpeningSides,
    effectiveEndDate,
  }: Pick<
    Awaited<ReturnType<typeof serveAccountListForCompanyStep1>>,
    | "engineFigures"
    | "ledgers"
    | "customerByLedger"
    | "balStartDate"
    | "displayedCustomerFigures"
    | "workerAdvanceTables"
    | "banks"
    | "assets"
    | "employees"
    | "employeeOpeningSides"
    | "suppliers"
    | "supplierOpeningSides"
    | "effectiveEndDate"
  >,
  companyId: number
) {
  /** Dr-positive figures as the list shows them: an amount and its side. */
  const drPositive = (kind: "ledger" | "bank" | "fixedAsset", id: number) => {
    const { closing, opening } = engineFigures(kind, id);
    return {
      balance: closing.abs(),
      balanceSide: closing.greaterThanOrEqualTo(0) ? "Dr" : "Cr",
      openingBalance: opening.abs().toNumber(),
      openingBalanceSide: opening.greaterThanOrEqualTo(0) ? "Dr" : "Cr",
    };
  };
  /** An opening of zero keeps its master's side (the engine's rule) for display. */
  const masterSide = (kind: "ledger" | "bank", accountType: string | null | undefined, side: string | null) =>
    openingSideOf(kind, accountType, side).side;

  const accounts = [
    ...ledgers.map((account) => {
      const customerParty = customerByLedger.get(account.id);
      if (customerParty) {
        const closing = toMoney(customerParty.closing);
        const opening = toMoney(balStartDate ? customerParty.opening : customerParty.masterOpening);
        const partyFigures = displayedCustomerFigures?.get(customerParty.id as number);
        const partySplit = partyFigures ? splitBalanceFields(partyFigures) : null;
        return {
          id: `ledger-${account.id}`,
          accountId: account.id,
          type: "ledger",
          code: account.code,
          name: account.name,
          accountType: account.accountType,
          subType: account.subType,
          balance: closing.abs().toFixed(2),
          balanceSide: closing.lessThan(0) ? "Cr" : "Dr",
          openingBalance: opening.abs().toNumber(),
          openingBalanceSide: opening.lessThan(0) ? "Cr" : "Dr",
          active: account.active,
          parentId: account.parentId,
          customerId: customerParty.id,
          balanceBasis: "ledger" as const,
          notInLedgerTotal: customerParty.memoTotal,
          // Optional display-only Parties amount; do not replace the GL book
          // fields used by other reports, vouchers or financial calculations.
          ...(partySplit
            ? {
                partyBalance: partySplit.balance.toFixed(2),
                partyBalanceSide: partySplit.balanceSide,
                partyBalanceBasis: partySplit.balanceBasis,
                partyLedgerBalance: partySplit.ledgerBalance.toFixed(2),
                heldUnfinalizedCharges: partySplit.heldUnfinalizedCharges,
              }
            : {}),
        };
      }

      const figures = drPositive("ledger", account.id);
      const workerTable = workerAdvanceTables.get(account.id);
      return {
        id: `ledger-${account.id}`,
        accountId: account.id,
        type: "ledger",
        code: account.code,
        name: account.name,
        accountType: account.accountType,
        subType: account.subType,
        balance: figures.balance.toFixed(2),
        balanceSide: figures.balanceSide,
        openingBalance: figures.openingBalance,
        openingBalanceSide:
          figures.openingBalance === 0
            ? masterSide("ledger", account.accountType, account.openingBalanceSide)
            : figures.openingBalanceSide,
        active: account.active,
        parentId: account.parentId,
        ...(workerTable
          ? {
              notInLedgerTotal: workerTable
                .minus(figures.balanceSide === "Dr" ? figures.balance : figures.balance.negated())
                .toFixed(2),
            }
          : {}),
      };
    }),
    ...banks.map((account) => {
      const figures = drPositive("bank", account.id);
      return {
        id: `bank-${account.id}`,
        accountId: account.id,
        type: "bank",
        code: account.code,
        name: `${account.name} (${account.bankName})`,
        balance: figures.balance.toFixed(2),
        balanceSide: figures.balanceSide,
        openingBalance: figures.openingBalance,
        openingBalanceSide:
          figures.openingBalance === 0
            ? masterSide("bank", "Bank", account.openingBalanceSide)
            : figures.openingBalanceSide,
        active: account.active,
        parentId: null,
      };
    }),
    ...assets.map((asset) => {
      const figures = drPositive("fixedAsset", asset.id);
      return {
        id: `asset-${asset.id}`,
        accountId: asset.id,
        type: "fixedAsset",
        code: asset.code,
        name: asset.name,
        balance: figures.balance.toFixed(2),
        balanceSide: figures.balanceSide,
        openingBalance: figures.openingBalance,
        openingBalanceSide: figures.openingBalance === 0 ? "Dr" : figures.openingBalanceSide,
        active: asset.active,
        parentId: null,
      };
    }),
    ...employees.map((employee) => {
      // Employees are credit-normal (Cr positive); the engine's opening side
      // rule applies (a sideless employee opening is Cr).
      const { closing, opening } = engineFigures("employee", employee.id);
      // The employee cache can retain the wrong sign for a debit opening.
      // Always display the posted ledger closing, including in All Time.
      const netBalance = closing.negated();
      const openingCr = opening.negated();
      const storedSide = employeeOpeningSides.get(employee.id) ?? "Cr";
      return {
        id: `employee-${employee.id}`,
        accountId: employee.id,
        type: "employee",
        code: employee.code,
        name: `${employee.firstName} ${employee.lastName}`,
        balance: netBalance.abs().toFixed(2),
        balanceSide: netBalance.greaterThanOrEqualTo(0) ? "Cr" : "Dr",
        openingBalance: openingCr.abs().toNumber(),
        openingBalanceSide: openingCr.isZero() ? storedSide : openingCr.greaterThan(0) ? "Cr" : "Dr",
        active: employee.active,
        parentId: null,
      };
    }),
  ];

  // Factory and Properties companies never expose supplier accounts here.
  // Wave 14: every supplier the company owns is listed, with or without
  // activity; a child company (companies.parent_company_id) used to hide its
  // own suppliers that had no lines and no opening.
  const supplierAccountsList =
    suppliers.length === 0
      ? []
      : await (async () => {
          return (
            await Promise.all(
              suppliers.map(async (supplier) => {
                // Same period as the other families: lines up to the end
                // date count, and lines before the start date are carried
                // into the opening.
                const {
                  balance: calculatedBalance,
                  openingBalance: storedOpening,
                  openingBalanceSide: storedOpeningSide,
                  periodOpeningBalance,
                } = await getSupplierBalanceForContext(
                  { ...supplier, openingBalanceSide: supplierOpeningSides.get(supplier.id) ?? "Cr" },
                  companyId,
                  { allowUnconfiguredLegacyScope: true, endDate: effectiveEndDate, startDate: balStartDate }
                );

                const balanceSide = calculatedBalance >= 0 ? "Cr" : "Dr";
                const openingBalance = balStartDate ? Math.abs(periodOpeningBalance) : storedOpening;
                const openingBalanceSide = balStartDate ? (periodOpeningBalance >= 0 ? "Cr" : "Dr") : storedOpeningSide;

                return {
                  id: `supplier-${supplier.id}`,
                  accountId: supplier.id,
                  type: "supplier",
                  code: supplier.code,
                  name: supplier.legalName,
                  balance: calculatedBalance.toFixed(2),
                  balanceSide,
                  openingBalance,
                  openingBalanceSide,
                  active: supplier.active,
                  parentId: null,
                  ...(supplier.companyId !== companyId ? { postedFromOtherCompany: true } : {}),
                };
              })
            )
          ).filter((s): s is NonNullable<typeof s> => s !== null);
        })();
  return { accounts, supplierAccountsList };
}
