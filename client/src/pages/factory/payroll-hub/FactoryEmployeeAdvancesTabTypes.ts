// Extracted from ./FactoryEmployeeAdvancesTab.tsx to keep that module under the source-size cap.
import { toEmployeeAdvanceRow } from "../people/EmployeeAdvancesCard";
import { formatUsd } from "@/lib/moneyDisplay";

import { toIsoLocalDate } from "@/lib/format/dates";
import { formatNumber } from "@/lib/format/numbers";
export interface Employee {
  id: number;
  code: string;
  firstName: string;
  lastName: string;
}

export interface AdvanceRecord {
  id: number;
  employeeId: number;
  advanceDate: string;
  amount: string;
  remainingBalance: string;
  cashAccountId: number | null;
  cashAccountName: string | null;
  notes: string | null;
  fullyPaid: boolean;
  firstName: string;
  lastName: string;
  employeeCode: string;
}

/** The advances endpoint returns raw database rows (snake_case); accept either spelling. */
export function toAdvanceRecord(row: Record<string, unknown>): AdvanceRecord {
  const read = (camel: string, snake: string) => row[camel] ?? row[snake];
  const cashAccountId = read("cashAccountId", "cash_account_id");
  const cashAccountName = read("cashAccountName", "cash_account_name");
  return {
    ...toEmployeeAdvanceRow(row),
    advanceDate: String(read("advanceDate", "advance_date") ?? "").slice(0, 10),
    employeeId: Number(read("employeeId", "employee_id")),
    cashAccountId: cashAccountId == null ? null : Number(cashAccountId),
    cashAccountName: cashAccountName == null ? null : String(cashAccountName),
    firstName: String(read("firstName", "first_name") ?? ""),
    lastName: String(read("lastName", "last_name") ?? ""),
    employeeCode: String(read("employeeCode", "employee_code") ?? ""),
  };
}

export interface RepaymentRecord {
  id: number;
  advanceId: number;
  employeeId: number;
  repaymentDate: string;
  amount: string;
  notes: string | null;
  firstName: string;
  lastName: string;
}

export interface CashAccount {
  id: number;
  name: string;
  code: string;
}

export function fmt(val: string | number | null | undefined) {
  const n = parseFloat(String(val || 0));
  return isNaN(n) ? "0.00" : formatNumber(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtUsd(val: string | number | null | undefined) {
  const n = parseFloat(String(val || 0));
  return formatUsd(isNaN(n) ? 0 : n, 2);
}

export const today = () => toIsoLocalDate(new Date());
