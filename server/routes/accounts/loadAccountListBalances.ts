// Extracted from ./all.ts
import { isExcludedFromCompany12ManagementReports } from "../../lib/payrollOverpaymentReporting";
import type { Request } from "express";
import { readLedgerClassificationNames } from "../../services/accounting/ledgerRoleIdentity";
import { db } from "../../db";
import { storage } from "../../storage";
import { loadAccountListSuppliers } from "../../services/accounting/balances/accountListSuppliers";
import { sql } from "drizzle-orm";
import {
  assertPartyBalancePeriod,
  loadBalanceRows,
  toPartyBalance,
  type PartyBalance,
} from "../../services/accounting/balances/ledgerBalanceEngine";
import { getClientDate } from "../../lib/dateUtils";
import { loadPartyOpeningSides } from "../../services/helpers/partyOpeningSide";
import { resultRows } from "../../lib/queryResult";
import { isSystemOnlyLedgerAccount } from "../../lib/systemOnlyLedgerAccounts";
import type Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../lib/money";
import { loadCustomerListFigures } from "../../services/factory/customers-core/customerLedgerSplit";
import { isArchivedHadiRentExpenseLedger } from "../../services/rental/hadiRentExpenseConsolidation";

export async function loadAccountListBalances(req: Request, companyId: number) {
  const analyticsProfile = req.query.profile === "analytics";
  // Operational ledgers/statement screens need the posted USD book balance.
  // Live FX translation is a separate reporting projection and must not
  // silently replace the balance used to reconcile vouchers.
  const bookBalanceRequested = req.query.balanceBasis === "book";

  const asOfDate = getClientDate(req);
  const { scope, effectiveEndDate, balStartDate } = resolveBalancePeriod(req, companyId);

  // Analytics renders only ledger, bank and fixed-asset balances. Avoid
  // loading employee/supplier account families that would be discarded by
  // the compact profile after all their balance work had already run.
  const currentCompanyPromise = storage.getCompanyById(companyId);
  const [currentCompany, ledgersAll, banks, assets, employees, suppliers, engineRows] = await Promise.all([
    currentCompanyPromise,
    storage.getAllLedgerAccounts(companyId, true),
    storage.getAllBankAccounts(companyId),
    storage.getAllFixedAssets(companyId),
    analyticsProfile ? Promise.resolve([]) : storage.getAllEmployees(companyId),
    analyticsProfile
      ? Promise.resolve([])
      : currentCompanyPromise.then((company) =>
          company?.companyType === "factory" || company?.companyType === "properties"
            ? []
            : loadAccountListSuppliers(companyId)
        ),
    loadBalanceRows(db, scope),
  ]);
  const roleNames = await readLedgerClassificationNames(db, companyId);
  const ledgers = ledgersAll
    .filter(
      (a) =>
        !["sp_stock", "sp_opnbal"].includes(a.subType ?? "") &&
        !isSystemOnlyLedgerAccount({ ...a, name: roleNames.get(a.id) ?? a.name }) &&
        !isExcludedFromCompany12ManagementReports(companyId, a) &&
        !isArchivedHadiRentExpenseLedger(a)
    )
    .map((account) => ({
      ...account,
      ...(roleNames.has(account.id) ? { classificationName: roleNames.get(account.id) } : {}),
    }));
  const isFactoryCompany = currentCompany?.companyType === "factory";
  const employeeOpeningSides = await loadPartyOpeningSides(
    "employees",
    employees.map((employee) => employee.id)
  );

  // For factory companies, the "Factory worker advances" ledger shows its
  // ledger balance; what the factory_worker_advances table holds over it is
  // reported in `notInLedgerTotal` (it used to replace the balance).
  const workerAdvanceTables = new Map<number, Decimal>();

  if (isFactoryCompany) {
    const workerAdvLedger = ledgers.find(
      (a) =>
        (roleNames.get(a.id) ?? a.name ?? "").toLowerCase().replace(/\s+/g, " ").trim() === "factory worker advances"
    );
    if (workerAdvLedger) {
      const workerAdvRes = await db.execute(sql`
            SELECT COALESCE(SUM(remaining_balance::numeric), 0) AS total
            FROM factory_worker_advances
            WHERE company_id = ${companyId}
              AND remaining_balance > 0
          `);
      const workerAdvRow = resultRows(workerAdvRes)[0] ?? {};
      const workerAdvancesValue = toMoney(String(workerAdvRow.total ?? "0"));
      workerAdvanceTables.set(workerAdvLedger.id, workerAdvancesValue);
    }
  }
  // All list families use the same posted lines, ownership and period. A linked
  // ledger displays its customer's row, including the customer's own opening.
  const visibleLedgerIds = new Set(ledgers.map((ledger) => ledger.id));
  const customerByLedger = new Map<number, PartyBalance>();
  const engineByKind = new Map<string, PartyBalance>();
  for (const row of engineRows) {
    if (row.id === null) continue;
    const updateCustomerByLedger = () => {
      if (row.kind === "customer") {
        if (row.linkedLedgerAccountId !== null && visibleLedgerIds.has(row.linkedLedgerAccountId)) {
          customerByLedger.set(row.linkedLedgerAccountId, toPartyBalance(row));
        }
      } else if (row.kind !== "factorySupplier" && row.kind !== "unassigned" && row.kind !== "missingAccount") {
        engineByKind.set(`${row.kind}:${row.id}`, toPartyBalance(row));
      }
    };
    updateCustomerByLedger();
  }
  const displayedCustomerFigures = analyticsProfile
    ? null
    : await loadCustomerListFigures(companyId, [...customerByLedger.values()], effectiveEndDate);
  const ZERO = new MoneyDecimal(0);
  /** Dr-positive closing and the opening shown (carried with a start date, else the master's). */
  const engineFigures = (kind: "ledger" | "bank" | "fixedAsset" | "employee" | "supplier", id: number) => {
    const party = engineByKind.get(`${kind}:${id}`);
    return {
      closing: party ? toMoney(party.closing) : ZERO,
      opening: party ? toMoney(balStartDate ? party.opening : party.masterOpening) : ZERO,
    };
  };
  return {
    analyticsProfile,
    bookBalanceRequested,
    banks,
    assets,
    employees,
    ledgers,
    suppliers,
    employeeOpeningSides,
    workerAdvanceTables,
    asOfDate,
    balStartDate,
    effectiveEndDate,
    customerByLedger,
    displayedCustomerFigures,
    engineFigures,
  };
}

function resolveBalancePeriod(req: Request, companyId: number) {
  const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
  const balStartDate =
    typeof req.query.startDate === "string" && ISO_DATE.test(req.query.startDate) ? req.query.startDate : undefined;
  const effectiveEndDate =
    typeof req.query.endDate === "string" && ISO_DATE.test(req.query.endDate) ? req.query.endDate : undefined;
  // One end-date rule with the balance engine (wave 17 A, statementWindow.ts):
  // an explicit endDate cuts the balances; without one they are everything
  // posted, as every other balance card (it used to stop at the client's today).
  const scope = { companyId, asOf: effectiveEndDate ?? null, from: balStartDate ?? null };
  assertPartyBalancePeriod(scope);
  return { scope, effectiveEndDate, balStartDate };
}
