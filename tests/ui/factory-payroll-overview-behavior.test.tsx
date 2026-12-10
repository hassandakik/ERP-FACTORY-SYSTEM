/**
 * Factory Payroll & Benefits overview, rendered: the projection total keeps
 * its last amount while a new period is being calculated (no loading dots),
 * a payroll batch summarizes paid and pending workers, selects only payable
 * workers, opens its detailed columns, and asks for confirmation before a
 * batch is deleted.
 */
import React from "react";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "./helpers";
import { FACTORY_MY_ACCESS_URL, factoryFullAccess, pageState, resetPageState, stubFetchRoutes } from "./pageMocks";

const preview = vi.hoisted(() => ({ resolvers: [] as Array<(rows: unknown) => void> }));

vi.mock("wouter", async () => (await import("./pageMocks")).wouterMock);
vi.mock("@/contexts/AppModeContext", async () => (await import("./pageMocks")).appModeMock);
vi.mock("@/contexts/CompanyContext", async () => (await import("./pageMocks")).companyMock);
vi.mock("@/contexts/CurrencyContext", async () => (await import("./pageMocks")).currencyMock);
vi.mock("@/contexts/DateFormatContext", async () => (await import("./pageMocks")).dateFormatMock);
vi.mock("@/contexts/ConnectivityContext", async () => (await import("./pageMocks")).connectivityMock);
vi.mock("@/contexts/LocationContext", async () => (await import("./pageMocks")).locationContextMock);
vi.mock("@/contexts/CursorNavContext", async () => (await import("./pageMocks")).cursorNavMock);
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest: vi.fn(async (_method: string, url: string) => {
    if (url !== "/api/factory/payrolls/preview?summary=1") return { ok: true, json: async () => ({}) };
    const rows = await new Promise((resolve) => preview.resolvers.push(resolve));
    return { ok: true, json: async () => rows };
  }),
}));

const payroll = (id: number, workerId: number, status: string, net: string) => ({
  id,
  workerId,
  periodStart: "2026-01-01",
  periodEnd: "2026-01-15",
  baseSalary: net,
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
  netSalary: net,
  status,
  cashAccountId: null,
  paidAt: status === "PAID" ? "2026-01-16T10:00:00Z" : null,
  notes: null,
  presentDays: "13",
  absentDays: "0",
  worker: { id: workerId, fullName: `Worker ${workerId}`, employeeCode: null, position: null },
});

beforeEach(() => {
  resetPageState();
  pageState.appMode = "factory";
  pageState.companyType = "factory";
  preview.resolvers.length = 0;
  stubFetchRoutes({
    "/api/factory/payrolls": [payroll(1, 11, "PENDING", "200.00"), payroll(2, 12, "PAID", "150.00")],
    "/api/factory/workers": [
      { id: 11, fullName: "Worker 11", active: true },
      { id: 12, fullName: "Worker 12", active: true },
    ],
    "/api/factory/cash-accounts": [],
  });
});
afterEach(() => cleanup());

async function mount() {
  const { default: FactoryPayrollTab } = await import("@/pages/factory/workers-hub/FactoryPayrollTab");
  renderWithProviders(<FactoryPayrollTab />, { seedQueries: [[[FACTORY_MY_ACCESS_URL, 1], factoryFullAccess()]] });
}

describe("Factory payroll overview", () => {
  it("keeps the last projection total visible while another period is calculated", async () => {
    const user = userEvent.setup();
    await mount();
    const total = await screen.findByTestId("stat-projection-total");
    expect(total).toHaveTextContent("—");
    await waitFor(() => expect(preview.resolvers).toHaveLength(1));
    preview.resolvers[0]({ net: 150 });
    await waitFor(() => expect(total).toHaveTextContent("$150.00"));

    await user.click(screen.getByTestId("select-projection-period"));
    await user.click(await screen.findByRole("option", { name: "Daily" }));
    await waitFor(() => expect(preview.resolvers).toHaveLength(2));
    // Still calculating the new period: the previous amount stays.
    expect(total).toHaveTextContent("$150.00");
    preview.resolvers[1]({ net: 70 });
    await waitFor(() => expect(total).toHaveTextContent("$70.00"));
  });

  it("summarizes a batch, selects only payable workers, shows its columns and confirms deletion", async () => {
    const user = userEvent.setup();
    await mount();
    const [group] = await screen.findAllByTestId(/^group-/);
    expect(group).toHaveTextContent("1 paid");
    expect(group).toHaveTextContent("1 pending");

    await user.click(within(group).getByRole("checkbox", { name: "Select all payable workers in batch" }));
    await user.click(group);
    const headings = screen
      .getAllByRole("columnheader")
      .map((cell) => cell.textContent?.trim())
      .filter(Boolean);
    expect(headings).toEqual(
      expect.arrayContaining([
        "Worker",
        "Present",
        "Absent",
        "Production Bonus",
        "Other Bonus",
        "Deductions",
        "Advances",
        "Net",
        "Status",
        "Paid On",
      ])
    );
    expect(screen.getByTestId("checkbox-payroll-1")).toBeChecked();
    expect(screen.queryByTestId("checkbox-payroll-2")).not.toBeInTheDocument();

    await user.click(within(group).getByTitle(/Delete batch/));
    const confirm = await screen.findByRole("dialog");
    expect(confirm).toHaveTextContent(/reverse all 2 payroll records/);
  });
});
