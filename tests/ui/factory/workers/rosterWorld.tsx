/** The factory worker roster as the API returns it, and the page that shows it. */
import { screen } from "@testing-library/react";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import FactoryWorkers from "@/pages/factory/workers-hub/FactoryWorkers";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";

export const WORKERS = "/api/factory/workers";
export const worker = (id: number, fullName: string, changes = {}) => ({
  id,
  fullName,
  employeeCode: `HMD${id}`,
  active: true,
  position: "Press",
  department: "Sorting",
  nationality: "Rwandan",
  city: "Kigali",
  country: "Rwanda",
  phone1: "0788",
  salaryType: "Monthly",
  payFrequency: "Monthly",
  paymentMethod: "Cash",
  baseSalary: "300.00",
  transportAllowance: "0.00",
  pendingAdvanceBalance: "0.00",
  dateJoined: "2025-01-10",
  contractStartDate: null,
  photoUrl: null,
  ...changes,
});
export const workers = [
  worker(10, "Bruno Keza", {
    position: "Loader",
    baseSalary: "5000.00",
    transportAllowance: "40.00",
    contractStartDate: "2026-02-01",
  }),
  worker(2, "Alice Uwase", { pendingAdvanceBalance: "75.50" }),
  worker(3, "Chantal Mbabazi", {
    position: null,
    department: null,
    nationality: null,
    city: null,
    country: "Uganda",
    baseSalary: null,
    salaryType: "Per Bale",
    employeeCode: null,
  }),
  worker(4, "Left Last Year", { active: false, baseSalary: "100.00" }),
];
export const due = (net: number, changes = {}) => ({
  periodStart: "2026-06-01",
  periodEnd: "2026-06-15",
  base: net,
  transport: 0,
  absenceDays: 0,
  presentDays: 0,
  attendanceRecorded: false,
  pendingDeductions: 0,
  advanceDeducted: 0,
  net,
  lastPaidThrough: null,
  ...changes,
});
export const amountDue = {
  2: due(120.5, {
    base: 200,
    transport: 6,
    attendanceRecorded: true,
    presentDays: 12,
    absenceDays: 1,
    pendingDeductions: 10,
    advanceDeducted: 75.5,
    lastPaidThrough: "2026-05-31",
  }),
  3: due(0),
};

export function openRoster({ api, ...options }: RenderPageOptions = {}) {
  return renderPage(<FactoryWorkers />, {
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (fake) => {
      fake.get(WORKERS, workers);
      fake.get(`${WORKERS}/amount-due`, amountDue);
      fake.get(`${WORKERS}/document-counts`, { 2: 3 });
      fake.get(`${WORKERS}/nationalities`, ["Rwandan", "Ugandan"]);
      fake.get("/api/factory/settings", {});
      fake.get("/api/factory/cash-accounts", [{ id: 4, name: "Main cash", code: "1001" }]);
      fake.get("/api/excel-export/appearance", {
        appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
        companyName: "Test Co",
      });
      api?.(fake);
    },
  });
}
export const click = async (page: RenderedPage, testId: string) => page.user.click(await screen.findByTestId(testId));
export const listed = () => screen.queryAllByTestId(/^row-worker-/).map((row) => row.dataset.testid?.slice(11));
