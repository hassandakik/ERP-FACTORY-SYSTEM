// Extracted from ./FactoryEmployeeAdvancesTab.tsx to keep that module under the source-size cap.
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
