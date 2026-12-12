import React from "react";
import { screen, waitFor } from "@testing-library/react";
import { renderPage, type RenderPageOptions } from "./pageHarness";
import { queryClient } from "@/lib/queryClient";
import FactoryPayrollHub from "@/pages/factory/payroll-hub/FactoryPayrollHub";

const worker = {
  id: 7,
  active: true,
  fullName: "Amina Dia",
  employeeCode: "W-007",
  position: "Press",
  nationality: "Senegalese",
  salaryType: "Monthly",
  baseSalary: "420",
  transportAllowance: "20",
  pendingAdvanceBalance: "12",
};
const member = {
  id: 7,
  companyId: 1,
  name: "Amina Dia",
  active: true,
  amount: "25",
  startDate: "2026-10-01",
  insuranceNumber: "I-123",
};
const path = "/factory/payroll-hub";
function open(search: string, configure?: RenderPageOptions["api"], options?: Partial<RenderPageOptions>) {
  window.history.replaceState(null, "", path + search);
  return renderPage(<FactoryPayrollHub />, {
    route: path + search,
    appMode: "factory",
    role: "Admin",
    api: (api) => {
      api.get("/api/factory/settings", {});
      api.get("/api/factory/workers", [worker]);
      api.get("/api/factory/workers/document-counts", { 7: 3 });
      api.get("/api/factory/workers/amount-due", {
        7: {
          periodStart: "2026-11-01",
          periodEnd: "2026-11-15",
          base: 123.45,
          transport: 0,
          presentDays: 13,
          absenceDays: 0,
          net: 123.45,
          attendanceRecorded: true,
          pendingDeductions: 0,
          advanceDeducted: 0,
          lastPaidThrough: null,
        },
      });
      api.get("/api/factory/worker-categories", []);
      api.get("/api/factory/workers/nationalities", ["Senegalese"]);
      api.get("/api/factory/cash-accounts", [{ id: 1, name: "Cash" }]);
      configure?.(api);
    },
    ...options,
  });
}
beforeEach(() => sessionStorage.clear());

it("loads the roster and its visible amounts, then reads worker form options only on edit", async () => {
  const page = open("?section=workers&tab=workers");
  const row = await screen.findByTestId("row-worker-7");
  await waitFor(() => expect(row).toHaveTextContent("123.45"));
  expect(page.api.callsTo("GET", "/api/factory/workers")).toHaveLength(1);
  for (const route of ["cash-accounts", "worker-categories", "workers/nationalities", "payrolls"])
    expect(page.api.callsTo("GET", "/api/factory/" + route)).toHaveLength(0);
  await page.user.type(screen.getByTestId("input-search"), "w٠٠٧");
  expect(screen.getByTestId("row-worker-7")).toBeInTheDocument();
  await page.user.click(screen.getByTestId("button-edit-worker-7"));
  expect(await screen.findByTestId("input-fullName")).toHaveValue("Amina Dia");
  await page.user.keyboard("{Escape}");
  await waitFor(() => expect(page.api.callsTo("GET", "/api/factory/workers/nationalities")).toHaveLength(1));
  expect(page.api.callsTo("GET", "/api/factory/workers/amount-due")).toHaveLength(1);
});

it("opens categories without reading the hidden worker list's due or document totals", async () => {
  const page = open("?section=workers&tab=workers&mode=categories", undefined, {
    factoryAccess: {
      companyId: 1,
      hasFactoryAccess: true,
      fullAccess: true,
      pageKeys: [],
      hiddenCostFields: ["hide_tab_workers_list"],
    },
  });
  await screen.findByTestId("worker-categories-page");
  await waitFor(() => expect(page.api.callsTo("GET", "/api/factory/worker-categories")).toHaveLength(1));
  expect(page.api.callsTo("GET", "/api/factory/workers/amount-due")).toHaveLength(0);
  expect(page.api.callsTo("GET", "/api/factory/workers/document-counts")).toHaveLength(0);
});

it("shows the projection summary and loads payroll form lookups when Run Payroll opens", async () => {
  const page = open("?section=workers&tab=payroll", (api) => {
    api.get("/api/factory/payrolls", []);
    api.post("/api/factory/payrolls/preview", { net: 145.25 });
  });
  const projection = await screen.findByTestId("stat-projection-total");
  await waitFor(() => expect(projection).toHaveTextContent("145.25"));
  expect(page.api.callsTo("POST", "/api/factory/payrolls/preview").at(0)?.query.get("summary")).toBe("1");
  expect(page.api.callsTo("GET", "/api/factory/workers")).toHaveLength(0);
  expect(page.api.callsTo("GET", "/api/factory/cash-accounts")).toHaveLength(0);
  await page.user.click(screen.getByTestId("button-run-payroll"));
  await waitFor(() => expect(screen.getByTestId("button-all-workers")).toHaveTextContent("All Active (1)"));
  expect(page.api.callsTo("GET", "/api/factory/workers").at(0)?.query.get("profile")).toBe("picker");
  expect(page.api.callsTo("GET", "/api/factory/cash-accounts")).toHaveLength(1);
});

it("opens insurance statement entries on demand for the active company and reuses the drawer response", async () => {
  const page = open("?section=insurance", (api) => {
    api.get("/api/insurance/members", [member]);
    api.get("/api/ledger-accounts", []);
    api.get("/api/insurance/members/7/entries", [
      { id: 12, voucherNumber: "V-12", voucherDate: "2026-12-01", creditAmount: "40", debitAmount: "10" },
    ]);
    queryClient.setQueryData(["/api/insurance/members", 2, 7, "entries"], [{ id: 88, voucherNumber: "Other company" }]);
  });
  const row = await screen.findByTestId("row-member-7");
  const entries = () => page.api.callsTo("GET", "/api/insurance/members/7/entries");
  expect(entries()).toHaveLength(0);
  await page.user.click(row);
  expect(await screen.findByTestId("row-entry-12")).toHaveTextContent("V-12");
  expect(screen.queryByText("Other company")).toBeNull();
  await page.user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByTestId("row-entry-12")).toBeNull());
  await page.user.click(row);
  await screen.findByTestId("row-entry-12");
  expect(entries()).toHaveLength(1);
});
