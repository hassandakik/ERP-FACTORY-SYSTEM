/** One worker with payrolls, advances, bales and documents, as the Factory API returns them. */
import { screen } from "@testing-library/react";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import FactoryWorkerDetail from "@/pages/factory/factory-worker-detail/FactoryWorkerDetail";
import { renderPage, type RenderPageOptions } from "../../pageHarness";

export const WORKER = "/api/factory/workers/7";
export const worker = {
  id: 7,
  companyId: 1,
  fullName: "Amina Diallo",
  employeeCode: "W-7",
  position: "Sorter",
  department: "Sorting",
  nationality: "Rwandan",
  phone1: "0780000001",
  dateJoined: "2026-02-10",
  contractStartDate: null,
  salaryType: "Monthly",
  baseSalary: "300.00",
  numberOfChildren: 2,
  notes: "Trained on wipers",
  photoUrl: null,
  active: true,
};
export const payroll = (id: number, changes = {}) => ({
  id,
  workerId: 7,
  periodStart: "2026-04-01",
  periodEnd: "2026-04-30",
  baseSalary: "300.00",
  bonuses: "20.00",
  deductions: "0.00",
  advances: "50.00",
  transport: null,
  netSalary: "270.00",
  status: "APPROVED",
  cashAccountId: null,
  paidAt: null,
  notes: null,
  ...changes,
});
export const advance = (id: number, changes = {}) => ({
  id,
  companyId: 1,
  workerId: 7,
  advanceDate: "2026-04-05",
  amount: "100.00",
  remainingBalance: "60.00",
  repaymentType: "salary_deduction",
  fullyPaid: false,
  notes: null,
  ...changes,
});
export const payrolls = [
  payroll(31, { status: "PAID", paidAt: "2026-05-02T09:00:00.000Z", cashAccountId: 4, transport: "15.00" }),
  payroll(32, { periodStart: "2026-05-01", periodEnd: "2026-05-31", netSalary: "250.00" }),
  payroll(33, { status: "DRAFT", periodStart: "2026-06-01", periodEnd: "2026-06-30", netSalary: "90.00" }),
];
export const advances = [
  advance(51, { notes: "School fees" }),
  advance(52, {
    repaymentType: "manual_repayment",
    advanceDate: "2026-02-03",
    amount: "200.00",
    remainingBalance: "80.00",
  }),
  advance(53, { repaymentType: "manual_repayment", remainingBalance: "0.00", fullyPaid: true }),
];

export function openWorker(tab?: string, { api, ...options }: RenderPageOptions = {}) {
  // The open tab is read from the browser address, not from the router.
  window.history.replaceState(null, "", `/factory/workers/7${tab ? `?tab=${tab}` : ""}`);
  return renderPage(<FactoryWorkerDetail />, {
    route: `/factory/workers/7${tab ? `?tab=${tab}` : ""}`,
    path: "/factory/workers/:id",
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (fake) => {
      fake.get(WORKER, worker);
      fake.get(`${WORKER}/stats`, {
        workerId: 7,
        workerName: "Amina Diallo",
        salaryType: "Monthly",
        totalBales: 41,
        totalKg: "2050.250",
        estimatedEarnings: "0.00",
        totalPaid: "270.00",
        payrollCount: 3,
        recentPayrolls: [],
      });
      fake.get(`${WORKER}/payrolls`, payrolls);
      fake.get(`${WORKER}/advances`, advances);
      fake.get("/api/factory/cash-accounts", [
        { id: 4, name: "Main cash", code: "1001" },
        { id: 5, name: "Bank", code: "1002" },
      ]);
      fake.get("/api/excel-export/appearance", {
        appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
        companyName: "Test Co",
      });
      api?.(fake);
    },
  });
}
export type WorkerScreen = ReturnType<typeof openWorker>;
export const click = async (page: WorkerScreen, testId: string) => page.user.click(await screen.findByTestId(testId));
