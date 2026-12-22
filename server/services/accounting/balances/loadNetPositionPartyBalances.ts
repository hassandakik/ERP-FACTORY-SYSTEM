import {
  applyPayrollMemoDelta,
  addWorkerAdvances,
  applyPayrollBalance,
  addFactoryBalances,
  addBankBalances,
  buildPartyMemos,
  addMissingParties,
} from "./partyBalanceAdjustments";

import type { PartyBalanceResult } from "./ledgerBalanceEngineTypes";

// Extracted from ./netPositionParties.ts
import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { readJnahHistoricalSupplierOpening } from "./readJnahHistoricalSupplierOpening";
import { loadSalaryAdvanceNetPositionAdjustments } from "../../../helpers/salaryAdvanceNetPosition";
import { getPartyBalancesByKind, type PartyBalance } from "./ledgerBalanceEngine";
import { defined } from "@shared/defined";

import {
  round2,
  netPositionPartyValue,
  groupMemo,
  employeeTypes,
  type NetPositionPartyLine,
  type NotInLedgerLine,
  type NetPositionPartyOptions,
} from "./netPositionPartiesHelpers";

import { erpPayrollBalance } from "./netPositionPayrollBalance";
import { loadWorkers } from "./loadWorkers";

/** The balances this net position lists, from one read; a kind it does not list is null. */
async function loadPartyResults(companyId: number, options: NetPositionPartyOptions) {
  const requested = {
    customer: true,
    supplier: options.suppliers,
    factorySupplier: options.factorySuppliers,
    employee: options.employees,
    bank: options.banks,
  };
  const kinds = (["customer", "supplier", "factorySupplier", "employee", "bank"] as const).filter((k) => requested[k]);
  const { results, missingAccountRows } = await getPartyBalancesByKind(
    db,
    { companyId, asOf: options.asOf },
    kinds.map((kind) => ({ kind, memo: kind === "factorySupplier" || (kind === "customer" && options.customers) }))
  );
  return {
    customerResult: defined(results.get("customer"), "customer balances"),
    supplierResult: results.get("supplier") ?? null,
    factorySupplierResult: results.get("factorySupplier") ?? null,
    employeeResult: results.get("employee") ?? null,
    bankResult: results.get("bank") ?? null,
    missingRows: options.missingAccounts ? missingAccountRows : null,
  };
}

export async function loadNetPositionPartyBalances(companyId: number, options: NetPositionPartyOptions) {
  const { asOf, codes } = options;
  const forUs: NetPositionPartyLine[] = [];
  const onUs: NetPositionPartyLine[] = [];
  const memo: NotInLedgerLine[] = [];
  const customerLedgerIds = new Set<number>();
  let payrollSigned = 0;

  const { customerResult, supplierResult, factorySupplierResult, employeeResult, bankResult, missingRows } =
    await loadPartyResults(companyId, options);

  addMissingParties(missingRows, forUs, onUs, customerResult, customerLedgerIds);

  if (options.customers) {
    const memoLines = buildPartyMemos(customerResult, forUs, codes, onUs);
    memo.push(...groupMemo(memoLines));
  }

  addBankBalances(bankResult, forUs, onUs);

  if (supplierResult) {
    const historicalJnahOpening = await readJnahHistoricalSupplierOpening(companyId, asOf);
    // A supplier of another company this company posted to (owner decision 2)
    // has no master row here: show it under its own name and code.
    const sharedIds = supplierResult.parties
      .filter((party) => party.id !== null && party.code === null)
      .map((party) => party.id as number);
    const sharedMasters = new Map<number, { name: string; code: string }>();
    if (sharedIds.length > 0) {
      const rows = await db.execute<{ id: number; legal_name: string; code: string }>(
        sql`SELECT id, legal_name, code FROM suppliers WHERE id IN (${sql.join(
          sharedIds.map((id) => sql`${id}`),
          sql`, `
        )})`
      );
      for (const row of rows.rows) sharedMasters.set(Number(row.id), { name: row.legal_name, code: row.code });
    }
    addSupplierBalances(supplierResult, historicalJnahOpening, sharedMasters, onUs, forUs);
  }

  addFactoryBalances(factorySupplierResult, onUs, forUs, memo);
  if (employeeResult) {
    const ids = employeeResult.parties.map((party) => party.id).filter((id): id is number => id !== null);
    const types = await employeeTypes(companyId, ids);
    const isWorker = (party: PartyBalance) => party.id !== null && types.get(party.id)?.type === "Worker";
    let payrollDr = new MoneyDecimal(0);
    let workersDr = new MoneyDecimal(0);
    let currentBalanceCr = new MoneyDecimal(0);
    let employeesDr = new MoneyDecimal(0);
    const updateForUs = () => {
      for (const party of employeeResult.parties) {
        const value = toMoney(party.historicalBaseClosing);
        if (isWorker(party)) {
          workersDr = workersDr.plus(value);
          continue;
        }
        employeesDr = employeesDr.plus(value);
        if (party.id !== null) currentBalanceCr = currentBalanceCr.plus(toMoney(types.get(party.id)?.currentBalance));
        const addReceivable = (amount: number) => {
          forUs.push({
            name: party.name,
            code: "EMPLOYEE_RECEIVABLE",
            value: amount,
            category: "Employee Receivable",
            partyKind: "employee",
            partyId: party.id,
          });
        };
        if (options.employees === "factory") {
          const balance = round2(value.toNumber());
          const applyBalance = () => {
            if (balance > 0) addReceivable(balance);
          };
          applyBalance();
          if (balance < 0) payrollDr = payrollDr.plus(value);
          continue;
        }
        // A dated report must never use today's mutable payroll cache.
        // The balance engine has already applied the voucher cutoff and opening side.
        const payrollBalance = erpPayrollBalance(options.canonicalErpPayroll, value, types, party.id);
        if (payrollBalance > 0) {
          onUs.push({
            name: party.name,
            code: "PAYROLL_EMPLOYEE",
            value: payrollBalance,
            category: "Payroll",
            partyKind: "employee",
            partyId: party.id,
          });
        }
        if (payrollBalance < 0) addReceivable(-payrollBalance);
        payrollDr = payrollDr.minus(payrollBalance);
      }
    };
    updateForUs();
    payrollSigned = round2(payrollDr.negated().toNumber());
    applyPayrollBalance(codes, options, payrollSigned, onUs, forUs);
    // ERP Payroll's Advances tab is the authoritative current outstanding balance:
    // only unpaid salary advances contribute their remaining balance. Do not use the
    // worker subledger here, which can include unrelated worker transactions.
    const workers = await loadWorkers(options, companyId, asOf, workersDr);
    addWorkerAdvances(workers, forUs, onUs);

    // The salary-advance table's remaining balance over what the ledger holds
    // for the same advances (the old reports replaced the posted debit by it).
    const managed = await loadSalaryAdvanceNetPositionAdjustments(companyId, asOf);
    const advanceDelta = round2(managed.reduce((sum, a) => sum + a.remainingBalance - a.postedDebit, 0));
    if (advanceDelta !== 0) {
      memo.push({
        label: "Salary advances: advances-table remaining balance differs from the ledger",
        code: "NOT_IN_LEDGER_SALARY_ADVANCES",
        value: advanceDelta,
        category: "Not yet in the ledger",
        count: managed.length,
      });
    }
    applyPayrollMemoDelta(options, asOf, currentBalanceCr, employeesDr, memo);
  }
  return { forUs, onUs, memo, customerLedgerIds, payrollSigned };
}

function buildBase(shared: { name: string; code: string } | undefined, party: PartyBalance) {
  return {
    name: shared?.name ?? party.name,
    code: shared?.code ?? party.code ?? "",
    partyKind: "supplier" as const,
    partyId: party.id,
  };
}

function addSupplierBalances(
  supplierResult: PartyBalanceResult,
  historicalJnahOpening: number,
  sharedMasters: Map<number, { name: string; code: string }>,
  onUs: NetPositionPartyLine[],
  forUs: NetPositionPartyLine[]
) {
  for (const party of supplierResult.parties) {
    const restoredOpening = party.id === 28 ? historicalJnahOpening : 0;
    const owed = round2(-netPositionPartyValue(party) + restoredOpening);
    if (Math.abs(owed) < 0.01) continue;
    const shared = party.id !== null ? sharedMasters.get(party.id) : undefined;
    const base = buildBase(shared, party);
    if (owed > 0) onUs.push({ ...base, value: owed, category: "Supplier" });
    else forUs.push({ ...base, value: -owed, category: "Supplier Overpayment" });
  }
}
