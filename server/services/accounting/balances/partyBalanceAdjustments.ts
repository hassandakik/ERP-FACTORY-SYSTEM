import type { Decimal } from "decimal.js";
import type { PartyBalanceResult } from "./ledgerBalanceEngineTypes";
import type { BalanceRow } from "./ledgerBalanceEngineLiveVouchersOf";
import { toPartyBalance } from "./ledgerBalanceEngine";
import { type PartyBalanceMemoLine } from "./unpostedMemo";
import {
  MISSING_ACCOUNT_CATEGORY,
  round2,
  netPositionPartyValue,
  groupMemo,
  type NetPositionPartyLine,
  type NotInLedgerLine,
  type NetPositionPartyOptions,
} from "./netPositionPartiesHelpers";

export function applyPayrollMemoDelta(
  options: NetPositionPartyOptions,
  asOf: string | null,
  currentBalanceCr: Decimal,
  employeesDr: Decimal,
  memo: NotInLedgerLine[]
) {
  if (options.payrollCurrentBalanceMemo && (!options.canonicalErpPayroll || !asOf)) {
    // employees.current_balance is Cr positive (we owe them); the ledger's
    // Employees net, Cr positive, is −employeesDr.
    const delta = round2(currentBalanceCr.plus(employeesDr).toNumber());
    if (delta !== 0) {
      memo.push({
        label: "Payroll: the payroll page's current balance differs from the ledger",
        code: "NOT_IN_LEDGER_PAYROLL_CURRENT_BALANCE",
        value: -delta,
        category: "Not yet in the ledger",
        count: 0,
      });
    }
  }
}

export function addWorkerAdvances(workers: number, forUs: NetPositionPartyLine[], onUs: NetPositionPartyLine[]) {
  if (workers > 0) {
    forUs.push({
      name: "Worker Advances (Prepaid)",
      code: "WORKER_LEDGER",
      value: workers,
      category: "Worker Advances",
      partyKind: "employee",
      partyId: null,
    });
  } else if (workers < 0) {
    onUs.push({
      name: "Workers Payable",
      code: "WORKER_LEDGER",
      value: -workers,
      category: "Payroll",
      partyKind: "employee",
      partyId: null,
    });
  }
}

export function applyPayrollBalance(
  codes: "erp" | "factory",
  options: NetPositionPartyOptions,
  payrollSigned: number,
  onUs: NetPositionPartyLine[],
  forUs: NetPositionPartyLine[]
) {
  const payrollCode = codes === "factory" ? "EMPLOYEE_PAYROLL_PAYABLE" : "PAYROLL_PAYABLE";
  const payrollCategory = codes === "factory" ? "Liability" : "Payroll";
  if (options.employees === "factory" && (payrollSigned > 0 || codes === "factory")) {
    onUs.push({
      name: "Payroll Payable",
      code: payrollCode,
      value: Math.max(0, payrollSigned),
      category: payrollCategory,
      partyKind: "employee",
      partyId: null,
    });
  }
  if (options.employees === "factory" && payrollSigned < 0) {
    forUs.push({
      name: "Payroll Overpayment",
      code: payrollCode,
      value: -payrollSigned,
      category: "Payroll",
      partyKind: "employee",
      partyId: null,
    });
  }
}

export function addFactoryBalances(
  factorySupplierResult: PartyBalanceResult | null,
  onUs: NetPositionPartyLine[],
  forUs: NetPositionPartyLine[],
  memo: NotInLedgerLine[]
) {
  if (factorySupplierResult) {
    const memoLines: PartyBalanceMemoLine[] = [];
    for (const party of factorySupplierResult.parties) {
      memoLines.push(...party.memoLines);
      const owed = round2(-netPositionPartyValue(party));
      if (Math.abs(owed) < 0.01) continue;
      const base = { name: party.name, partyKind: "factorySupplier" as const, partyId: party.id };
      if (owed > 0) onUs.push({ ...base, code: "SUPPLIER", value: owed, category: "Supplier" });
      else forUs.push({ ...base, code: "SUPPLIER_OVERPAID", value: -owed, category: "Supplier Overpayments" });
    }
    memo.push(...groupMemo(memoLines));
  }
}

export function addBankBalances(
  bankResult: PartyBalanceResult | null,
  forUs: NetPositionPartyLine[],
  onUs: NetPositionPartyLine[]
) {
  if (bankResult) {
    // Presented like a Cash/Bank ledger account in classifyNetPositionAccounts:
    // a debit balance is an asset, a credit (overdrawn) balance a liability.
    for (const party of bankResult.parties) {
      const value = round2(netPositionPartyValue(party));
      if (Math.abs(value) < 0.01 || party.id === null) continue;
      const base = {
        name: party.name,
        code: party.code ?? "",
        category: "Bank",
        partyKind: "bank" as const,
        partyId: party.id,
        bankAccountId: party.id,
      };
      if (value > 0) forUs.push({ ...base, value });
      else onUs.push({ ...base, value: -value });
    }
  }
}

export function buildPartyMemos(
  customerResult: PartyBalanceResult,
  forUs: NetPositionPartyLine[],
  codes: "erp" | "factory",
  onUs: NetPositionPartyLine[]
) {
  const memoLines: PartyBalanceMemoLine[] = [];
  for (const party of customerResult.parties) {
    memoLines.push(...party.memoLines);
    const value = round2(netPositionPartyValue(party));
    if (Math.abs(value) < 0.01) continue;
    const base = {
      ...(party.linkedLedgerAccountId !== null ? { id: party.linkedLedgerAccountId } : {}),
      name: party.name,
      category: "Customer",
      partyKind: "customer" as const,
      partyId: party.id,
    };
    if (value > 0) forUs.push({ ...base, code: codes === "factory" ? "CUSTOMER_DR" : (party.code ?? ""), value });
    else onUs.push({ ...base, code: codes === "factory" ? "CUSTOMER_CR" : (party.code ?? ""), value: -value });
  }
  return memoLines;
}

export function addMissingParties(
  missingRows: BalanceRow[] | null,
  forUs: NetPositionPartyLine[],
  onUs: NetPositionPartyLine[],
  customerResult: PartyBalanceResult,
  customerLedgerIds: Set<number>
) {
  for (const row of missingRows ?? []) {
    const party = toPartyBalance(row);
    const value = round2(netPositionPartyValue(party));
    if (Math.abs(value) < 0.01) continue;
    const base = {
      name: party.name,
      code: `MISSING_ACCOUNT_${party.id ?? ""}`,
      category: MISSING_ACCOUNT_CATEGORY,
      partyKind: "missingAccount" as const,
      partyId: party.id,
    };
    if (value > 0) forUs.push({ ...base, value });
    else onUs.push({ ...base, value: -value });
  }

  // Customer-owned ledgers are always left out of the ledger classification:
  // the engine rolls them into the customer (supplier-partner companies
  // exclude customers altogether, by design).
  for (const party of customerResult.parties) {
    if (party.linkedLedgerAccountId !== null) customerLedgerIds.add(party.linkedLedgerAccountId);
  }
}
