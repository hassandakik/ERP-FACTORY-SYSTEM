// Extracted from ./all.ts
import { isExcludedFromCompany12ManagementReports } from "../../lib/payrollOverpaymentReporting";
import type { Request } from "express";
import { db } from "../../db";
import { storage } from "../../storage";
import { isSupplierVisibleToCompany } from "../helpers/supplierBalanceHelpers";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { and, sql, isNull, inArray } from "drizzle-orm";
import {
  getPartyBalances,
  loadBalanceRows,
  toPartyBalance,
  type PartyBalance,
} from "../../services/accounting/balances/ledgerBalanceEngine";
import { getClientDate } from "../../lib/dateUtils";
import { loadPartyOpeningSides } from "../helpers/partyOpeningSide";
import { resultRows } from "../../lib/queryResult";
import { isSystemOnlyLedgerAccount } from "../../lib/systemOnlyLedgerAccounts";
import type Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../lib/money";
import { getCustomerLedgerAndMemo } from "../factory/customers-core/customerLedgerSplit";
import { isArchivedHadiRentExpenseLedger } from "../../services/rental/hadiRentExpenseConsolidation";

export async function loadAccountListBalances(req: Request, companyId: number) {
  const analyticsProfile = req.query.profile === "analytics";
  // Operational ledgers/statement screens need the posted USD book balance.
  // Live FX translation is a separate reporting projection and must not
  // silently replace the balance used to reconcile vouchers.
  const bookBalanceRequested = req.query.balanceBasis === "book";

  // Analytics renders only ledger, bank and fixed-asset balances. Avoid
  // loading employee/supplier account families that would be discarded by
  // the compact profile after all their balance work had already run.
  const currentCompanyPromise = storage.getCompanyById(companyId);
  const [currentCompany, ledgersAll, banks, assets, employees, allSuppliers] = await Promise.all([
    currentCompanyPromise,
    storage.getAllLedgerAccounts(companyId, true),
    storage.getAllBankAccounts(companyId),
    storage.getAllFixedAssets(companyId),
    analyticsProfile ? Promise.resolve([]) : storage.getAllEmployees(companyId),
    analyticsProfile
      ? Promise.resolve([])
      : currentCompanyPromise.then((company) =>
          company?.companyType === "factory" || company?.companyType === "properties" ? [] : storage.getAllSuppliers()
        ),
  ]);
  const ledgers = ledgersAll.filter(
    (a) =>
      !["sp_stock", "sp_opnbal"].includes(a.subType ?? "") &&
      !isSystemOnlyLedgerAccount(a) &&
      !isExcludedFromCompany12ManagementReports(companyId, a) &&
      !isArchivedHadiRentExpenseLedger(a)
  );
  const isFactoryCompany = currentCompany?.companyType === "factory";
  const isPropertiesCompany = currentCompany?.companyType === "properties";
  // getAllSuppliers() is not company-scoped, so foreign tenants' rows have to
  // be dropped here rather than left to the child-company activity filter
  // below, which a company resolving to itself never applies.
  const ownSuppliers =
    isFactoryCompany || isPropertiesCompany
      ? []
      : allSuppliers.filter((supplier) => isSupplierVisibleToCompany(supplier, companyId));
  // Wave 14, one supplier rule (the posting company): a supplier of another
  // company this company posted to is this company's payable too (as on the
  // Suppliers page, wave 13). The engine lists it with no code here.
  const postedElsewhereIds =
    isFactoryCompany || isPropertiesCompany || analyticsProfile
      ? []
      : (await getPartyBalances(db, { companyId, kind: "supplier" })).parties
          .filter((party) => party.id !== null && party.code === null)
          .map((party) => party.id as number)
          .filter((id) => !ownSuppliers.some((supplier) => supplier.id === id));
  const postedElsewhere =
    postedElsewhereIds.length === 0
      ? []
      : await db
          .select()
          .from(companyScopedSuppliers)
          .where(and(inArray(companyScopedSuppliers.id, postedElsewhereIds), isNull(companyScopedSuppliers.deletedAt)));
  const suppliers = [...ownSuppliers, ...postedElsewhere];

  const [employeeOpeningSides, supplierOpeningSides] = await Promise.all([
    loadPartyOpeningSides(
      "employees",
      employees.map((employee) => employee.id)
    ),
    loadPartyOpeningSides(
      "suppliers",
      suppliers.map((supplier) => supplier.id)
    ),
  ]);

  // For factory companies, the "Factory worker advances" ledger shows its
  // ledger balance; what the factory_worker_advances table holds over it is
  // reported in `notInLedgerTotal` (it used to replace the balance).
  const workerAdvanceTables = new Map<number, Decimal>();

  if (isFactoryCompany) {
    const workerAdvLedger = ledgers.find(
      (a) => (a.name || "").toLowerCase().replace(/\s+/g, " ").trim() === "factory worker advances"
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

  const asOfDate = getClientDate(req);
  const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
  const balStartDate =
    typeof req.query.startDate === "string" && ISO_DATE.test(req.query.startDate) ? req.query.startDate : undefined;
  const rawEndDate =
    typeof req.query.endDate === "string" && ISO_DATE.test(req.query.endDate) ? req.query.endDate : undefined;
  // One end-date rule with the balance engine (wave 17 A, statementWindow.ts):
  // an explicit endDate cuts the balances; without one they are everything
  // posted, as every other balance card (it used to stop at the client's today).
  const effectiveEndDate = rawEndDate;

  // A ledger account a customer owns shows that customer's balance from the
  // one balance engine (customer-owned opening counted once, its linked
  // ledger and customer-tagged lines, effective-date basis), the same figure
  // as the trial balance. Amounts not yet in the ledger (factory invoices
  // before the perpetual cut-over, factory POS credit sales, cache-only rows)
  // are reported in `notInLedgerTotal`, never added to `balance`; the factory
  // composite that used to add them is retired.
  const customerParties = await getPartyBalances(db, {
    companyId,
    kind: "customer",
    asOf: effectiveEndDate,
    from: balStartDate ?? null,
    memo: true,
  });
  const customerByLedger = new Map(
    customerParties.parties
      .filter((party) => party.linkedLedgerAccountId !== null)
      .map((party) => [party.linkedLedgerAccountId as number, party])
  );

  // The Accounts/Agent Ledger customer display must use the same projected
  // total as Factory Parties, which holds premature freight charges and
  // includes historical operational memo amounts. Keep the regular ledger
  // balance untouched for accounting and analytics consumers.
  const linkedCustomerIds = customerParties.parties
    .filter((party) => party.id !== null && party.linkedLedgerAccountId !== null)
    .map((party) => party.id as number);
  const displayedCustomerFigures =
    !analyticsProfile && linkedCustomerIds.length
      ? await getCustomerLedgerAndMemo(companyId, linkedCustomerIds, effectiveEndDate)
      : null;

  // Wave 18 C: ledger, bank, fixed-asset and employee balances are the
  // balance engine's rows (one scan of the company's lines): each line
  // counted once by the engine's ownership (a line naming a ledger and a
  // bank is the ledger's, no longer also the bank's), this company's
  // vouchers only, effective-date basis, and openings with the engine's side
  // rule (a sideless ledger opening takes its type's usual side). With a
  // start date the engine carries the earlier lines into the opening.
  const engineRows = await loadBalanceRows(db, {
    companyId,
    asOf: effectiveEndDate ?? null,
    from: balStartDate ?? null,
  });
  const engineByKind = new Map<string, PartyBalance>();
  for (const row of engineRows) {
    if (row.id === null) continue;
    if (row.kind === "ledger" || row.kind === "bank" || row.kind === "fixedAsset" || row.kind === "employee") {
      engineByKind.set(`${row.kind}:${row.id}`, toPartyBalance(row));
    }
  }
  const ZERO = new MoneyDecimal(0);
  /** Dr-positive closing and the opening shown (carried with a start date, else the master's). */
  const engineFigures = (kind: "ledger" | "bank" | "fixedAsset" | "employee", id: number) => {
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
    supplierOpeningSides,
    workerAdvanceTables,
    asOfDate,
    balStartDate,
    effectiveEndDate,
    customerByLedger,
    displayedCustomerFigures,
    engineFigures,
  };
}
