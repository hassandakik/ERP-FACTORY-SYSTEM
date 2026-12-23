/** Payroll records, the preview rows and the accounts of the factory Payroll tab, as the API returns them. */
import { screen } from "@testing-library/react";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import FactoryPayrollTab from "@/pages/factory/workers-hub/FactoryPayrollTab";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";

export const PAYROLLS = "/api/factory/payrolls";
export const MAY = "2026-05-01|2026-05-31";
export const APRIL = "2026-04-01|2026-04-30";

export const payroll = (id: number, status: string, changes = {}) => ({
  id,
  workerId: 10 + id,
  periodStart: "2026-05-01",
  periodEnd: "2026-05-31",
  baseSalary: "200.00",
  bonuses: "0",
  productionBonus: "0",
  pendingProductionBonus: "0",
  rejectedProductionBonus: "0",
  suggestedProductionBonus: "0",
  productionBonusPendingCount: 0,
  productionBonusApprovedCount: 0,
  productionBonusRejectedCount: 0,
  otherBonuses: "0",
  deductions: "0",
  advances: "0",
  netSalary: "200.00",
  status,
  cashAccountId: null,
  paidAt: status === "PAID" ? "2026-06-02" : null,
  notes: null,
  presentDays: "24",
  absentDays: "1.5",
  worker: { id: 10 + id, fullName: `Worker ${id}`, employeeCode: `W-${id}`, position: "Press" },
  ...changes,
});
export const preview = (id: number, changes = {}) => ({
  id,
  employeeCode: `W-${id}`,
  name: `Worker ${id}`,
  position: "Press",
  base: 200,
  bonus: 0,
  transportMonthly: 0,
  transportProrated: 0,
  pendingAdvances: [],
  totalAdvanceBalance: 0,
  pendingDeductions: 0,
  pendingDeductionRecords: [],
  outstandingLoans: [],
  totalLoanBalance: 0,
  net: 200,
  totalWorkingDays: 26,
  presentDays: 0,
  absentDays: 0,
  presentDates: [],
  absentDates: [],
  halfDayDates: [],
  ...changes,
});

export function openPayroll({ api, ...options }: RenderPageOptions = {}) {
  return renderPage(<FactoryPayrollTab />, {
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (fake) => {
      fake.get(PAYROLLS, [
        payroll(1, "DRAFT", { deductions: "5.00", advances: "10.00", productionBonus: "3.00" }),
        payroll(2, "APPROVED", { worker: undefined, presentDays: null, absentDays: "0" }),
        payroll(3, "PAID", { periodStart: "2026-04-01", periodEnd: "2026-04-30" }),
      ]);
      fake.post(`${PAYROLLS}/preview`, ({ query }) => (query.get("summary") ? { net: 400 } : [preview(11)]));
      fake.get("/api/factory/workers", [
        { id: 11, fullName: "Worker 1", position: "Press", active: true },
        { id: 12, fullName: "Worker 2", position: null, active: true },
        { id: 13, fullName: "Left", position: null, active: false },
      ]);
      fake.get("/api/factory/cash-accounts", [{ id: 4, name: "Main cash", code: "1001" }]);
      fake.get("/api/excel-export/appearance", {
        appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
        companyName: "Test Co",
      });
      api?.(fake);
    },
  });
}
export const press = async (page: RenderedPage, testId: string) => page.user.click(await screen.findByTestId(testId));
