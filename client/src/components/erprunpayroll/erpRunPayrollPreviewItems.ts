// Pure payroll preview calculations used by useERPRunPayrollStateModel.
import { nativePayrollAmounts } from "@shared/nativeEmployeeSalary";
import type { Employee, PreviewItem, SalaryAdvance, WorkerDeductionRow, WorkerGroup } from "./types";

/** Saved with the payroll items, so it stays English; screens translate it when shown. */
export const UNGROUPED_WORKERS = "Ungrouped";

export function advanceBalancesByEmployee(salaryAdvances: SalaryAdvance[]) {
  const map: Record<number, number> = {};
  for (const adv of salaryAdvances) {
    if (!adv.fullyPaid) {
      const bal = parseFloat(adv.remainingBalance || "0");
      if (bal > 0) map[adv.employeeId] = (map[adv.employeeId] || 0) + bal;
    }
  }
  return map;
}

export function pendingDeductionTotalsByEmployee(workerDeductionsRaw: WorkerDeductionRow[]) {
  const map: Record<number, number> = {};
  for (const d of workerDeductionsRaw) {
    if (!d.applied) {
      map[d.workerId] = (map[d.workerId] || 0) + parseFloat(d.amount || "0");
    }
  }
  return map;
}

export function workerGroupMemberships(workerGroups: WorkerGroup[]) {
  const map: Record<number, number[]> = {};
  for (const g of workerGroups)
    for (const m of g.members || []) {
      if (!map[m.id]) map[m.id] = [];
      map[m.id].push(g.id);
    }
  return map;
}

export interface PayrollPreviewInput {
  selectedWorkers: Set<number>;
  workerById: Record<number, Employee>;
  advanceBalanceByEmployee: Record<number, number>;
  pendingDeductionsByEmployee: Record<number, number>;
  salaryRate: number | null;
  workerGroups: WorkerGroup[];
  ungroupedWorkers: Employee[];
}

function previewItemFor(input: PayrollPreviewInput, w: Employee, label: string): PreviewItem {
  const id = w.id;
  const salary = parseFloat(w.monthlySalary || "0");
  const deduction = Math.min(input.advanceBalanceByEmployee[id] || 0, salary);
  const pendingDeductions = input.pendingDeductionsByEmployee[id] || 0;
  const nativeSalaryZmw = w.monthlySalaryZmw;
  const salaryRate = input.salaryRate;
  const native =
    nativeSalaryZmw != null && salaryRate != null
      ? {
          nativeSalaryZmw,
          salaryRate,
          ...nativePayrollAmounts(nativeSalaryZmw, salaryRate, deduction.toFixed(2), pendingDeductions.toFixed(2)),
        }
      : null;
  return {
    employeeId: id,
    employeeName: `${w.firstName} ${w.lastName}`.trim(),
    groupName: label,
    baseSalary: salary,
    deduction,
    pendingDeductions,
    netPay: native ? Number(native.netPay) : Math.max(0, salary - deduction - pendingDeductions),
    ...(native
      ? {
          nativeSalaryZmw: native.nativeSalaryZmw,
          salaryExchangeRate: native.salaryRate,
          nativeNetPayZmw: native.nativeNetPayZmw,
        }
      : {}),
  };
}

export function buildPayrollPreviewItems(input: PayrollPreviewInput): PreviewItem[] {
  const { selectedWorkers, workerById } = input;
  const items: PreviewItem[] = [];
  // A worker can belong to more than one worker group. Payroll is per employee,
  // so never add the same employee twice just because they have multiple memberships.
  const addedEmployeeIds = new Set<number>();
  function addGroup(label: string, memberIds: number[]) {
    for (const id of memberIds) {
      if (!selectedWorkers.has(id) || !workerById[id] || addedEmployeeIds.has(id)) continue;
      addedEmployeeIds.add(id);
      items.push(previewItemFor(input, workerById[id], label));
    }
  }
  for (const g of input.workerGroups)
    addGroup(
      g.name,
      (g.members || []).map((m) => m.id)
    );
  if (input.ungroupedWorkers.length > 0)
    addGroup(
      UNGROUPED_WORKERS,
      input.ungroupedWorkers.map((w) => w.id)
    );
  return items;
}

export function withPreviewDeduction(it: PreviewItem, val: string): PreviewItem {
  const ded = Math.max(0, parseFloat(val) || 0);
  const native =
    it.nativeSalaryZmw != null && it.salaryExchangeRate != null
      ? nativePayrollAmounts(it.nativeSalaryZmw, it.salaryExchangeRate, ded.toFixed(2), it.pendingDeductions.toFixed(2))
      : null;
  return {
    ...it,
    deduction: ded,
    netPay: native ? Number(native.netPay) : Math.max(0, it.baseSalary - ded - it.pendingDeductions),
    ...(native ? { nativeNetPayZmw: native.nativeNetPayZmw } : {}),
  };
}
