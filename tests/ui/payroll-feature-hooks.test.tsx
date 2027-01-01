import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import type { PayrollActionEnv, PayrollEmployee } from "@/pages/payroll/payrollContracts";
import { useBulkSalaryDeposit } from "@/pages/payroll/useBulkSalaryDeposit";
import { useBulkBonus } from "@/pages/payroll/useBulkBonus";
import { useEmployeeBonusDialog, usePendingBonuses } from "@/pages/payroll/useEmployeeBonusDialog";
import { useEmployeeStatement, toEmployeeTransactions } from "@/pages/payroll/useEmployeeStatement";
import { filterEmployees } from "@/pages/payroll/useEmployeeListFilter";
import { useToast } from "@/hooks/use-toast";
import { useWorkerPayments } from "@/pages/payroll/useWorkerPayments";
import { installFakeApi } from "./fakeApi";

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

/** The write environment the page builds from context, injected directly. */
function fakeEnv(overrides: Partial<PayrollActionEnv> = {}): PayrollActionEnv {
  return {
    apiRequest: vi.fn(async () => new Response(JSON.stringify({ results: [] }), { status: 200 })),
    companyId: 4,
    toast: vi.fn() as PayrollActionEnv["toast"],
    showError: (title) => (error) => {
      throw new Error(`${title}: ${String(error)}`);
    },
    assertCanChangeRecords: () => undefined,
    canChangeExistingRecords: true,
    changeDisabledReason: null,
    canCreate: () => true,
    ...overrides,
  };
}

function person(id: number, extra: Partial<PayrollEmployee> = {}): PayrollEmployee {
  return {
    id,
    firstName: `First${id}`,
    lastName: `Last${id}`,
    code: `E${id}`,
    employeeType: "Employee",
    monthlySalary: "100",
    active: true,
    calculatedBalance: "0",
    ...extra,
  } as PayrollEmployee;
}

describe("ERP payroll feature hooks (explicit boundaries)", () => {
  it("bulk salary deposit defaults each selected employee to the saved salary and posts only positive lines", async () => {
    const env = fakeEnv();
    const staff = [person(1, { monthlySalary: "1000" }), person(2, { monthlySalary: "0" }), person(3)];
    const { result } = renderHook(() => useBulkSalaryDeposit(env, staff), { wrapper });
    const messages = renderHook(() => useToast()).result;

    act(() => result.current.openBulkDeposit());
    expect(result.current.controller.bulkDepositDialogOpen).toBe(true);
    act(() => result.current.controller.handleSelectAllEmployees(true));
    expect(result.current.controller.bulkDepositTotal).toBe(1100);
    expect(result.current.controller.validSelectedEmployees.map((e) => e.id)).toEqual([1, 3]);

    act(() => result.current.controller.setBulkDepositAmounts((prev) => ({ ...prev, 3: "250" })));
    expect(result.current.controller.bulkDepositTotal).toBe(1250);

    await act(async () => {
      result.current.controller.bulkDepositMutation.mutate();
    });
    await waitFor(() => expect(result.current.controller.bulkDepositDialogOpen).toBe(false));
    expect(env.apiRequest).toHaveBeenCalledWith(
      "POST",
      "/api/payroll/bulk-deposit-employees",
      expect.objectContaining({
        deposits: [
          { employeeId: 1, amount: "1000" },
          { employeeId: 3, amount: "250" },
        ],
      })
    );
    expect(messages.current.toasts[0]).toMatchObject({
      title: "Saved",
      description: "Deposited salary for 2 employees",
    });
  });

  it("worker pay selection keeps the salary default until an amount is typed, and marks typed amounts USD", () => {
    const env = fakeEnv();
    const workers = [
      person(7, { employeeType: "Worker", monthlySalary: "600", monthlySalaryZmw: "12000" }),
      person(8, { employeeType: "Worker", monthlySalary: "300" }),
    ];
    const directory = { workerStaff: workers, cashAccounts: [], bankAccounts: [], bankAccountsLoading: false };
    const { result } = renderHook(() => useWorkerPayments(env, directory), { wrapper });

    act(() => result.current.selection.setWorkersSelected([7, 8], true));
    expect(result.current.selection.totalAmount).toBe(900);
    expect(result.current.bulkPaymentDialogProps.selectedPayments).toEqual([
      { workerId: 7, amount: "600", nativeSalary: "12000" },
      { workerId: 8, amount: "300", nativeSalary: null },
    ]);

    act(() => result.current.selection.updateAmount(7, "650"));
    act(() => result.current.selection.toggleWorker(8));
    expect(result.current.selection.selectedPayments.map((w) => w.id)).toEqual([7]);
    expect(result.current.bulkPaymentDialogProps.selectedPayments).toEqual([
      { workerId: 7, amount: "650", nativeSalary: null },
    ]);
  });

  it("a bonus saved from the single-employee dialog pre-fills the bulk bonus and is cleared after the deposit", async () => {
    const env = fakeEnv();
    const staff = [person(1, { balesBonusRate: "2" } as Partial<PayrollEmployee>)];
    const directory = { locations: [{ id: 11, name: "Main", companyId: 4 }], allCompanyLocations: [] };
    const { result } = renderHook(
      () => {
        const pending = usePendingBonuses();
        return {
          pending,
          bonus: useEmployeeBonusDialog(env, directory, pending),
          bulk: useBulkBonus(env, staff, pending),
        };
      },
      { wrapper }
    );

    act(() => result.current.bonus.openBonus(staff[0]));
    expect(result.current.bonus.dialogProps.balesRows[0].rate).toBe("2");
    act(() => result.current.bonus.dialogProps.setBonusTab("bales"));
    act(() =>
      result.current.bonus.dialogProps.setBalesRows([
        { locationId: "11", sourceCompanyId: "", qty: "5", rate: "2", preview: null, loading: false },
      ])
    );
    act(() => result.current.bonus.dialogProps.saveBonusToPending());
    expect(result.current.pending.pendingBonuses[1]).toEqual({
      amount: 10,
      description: "5 bales @ 2 (Main)",
      employeeName: "First1 Last1",
    });
    expect(result.current.bonus.dialogProps.open).toBe(false);

    act(() => result.current.bulk.openBulkBonus());
    expect(result.current.bulk.controller.bulkBonusAmounts).toEqual({ 1: "10.00" });
    await act(async () => {
      result.current.bulk.controller.bulkBonusMutation.mutate();
    });
    await waitFor(() => expect(result.current.pending.pendingBonuses).toEqual({}));
    expect(env.apiRequest).toHaveBeenCalledWith(
      "POST",
      "/api/payroll/bulk-bonus-employees",
      expect.objectContaining({ bonuses: [{ employeeId: 1, amount: "10.00" }] })
    );
  });

  it("the statement opens collapsed and reads the employee's ledger lines as signed amounts", async () => {
    const api = installFakeApi();
    api.get("/api/accounts/employee/:id/transactions", {
      transactions: [
        { id: 1, debitAmount: "40", voucherDate: "2026-12-01" },
        { id: 2, creditAmount: "15", date: "2026-12-02" },
      ],
    });
    const { result } = renderHook(() => useEmployeeStatement(), { wrapper });
    act(() => result.current.dialogProps.setStatementExpanded(true));
    act(() => result.current.openStatement(person(5)));
    expect(result.current.dialogProps.statementExpanded).toBe(false);
    await waitFor(() => expect(result.current.dialogProps.employeeTransactions).toHaveLength(2));
    expect(result.current.dialogProps.employeeTransactions.map((t) => [t.amount, t.isDebit, t.date])).toEqual([
      [40, true, "2026-12-01"],
      [15, false, "2026-12-02"],
    ]);
    expect(api.callsTo("GET", "/api/accounts/employee/5/transactions")).toHaveLength(1);
  });

  it("filters employees by name or code and by Active / Inactive / All", () => {
    const staff = [person(1), person(2, { active: false, code: "XY9" }), person(3, { firstName: "Zed" })];
    expect(filterEmployees(staff, "", "Active").map((e) => e.id)).toEqual([1, 3]);
    expect(filterEmployees(staff, "xy", "All").map((e) => e.id)).toEqual([2]);
    expect(filterEmployees(staff, "zed", "Inactive")).toEqual([]);
    expect(toEmployeeTransactions(null)).toEqual([]);
  });
});
