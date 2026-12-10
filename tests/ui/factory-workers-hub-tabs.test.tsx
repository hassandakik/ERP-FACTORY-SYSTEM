/**
 * Factory Workers hub and People hub: each worker section opens from a
 * deep link, a section switched off in Factory settings is not offered, a
 * user with every section hidden sees the restricted state, and the People
 * hub switches between workers, employees and insurance.
 */
import React from "react";
import { screen, waitFor } from "@testing-library/react";
import { FACTORY_WORKERS_HUB_TABS } from "@/pages/factory/config/navigationPresentation";
import FactoryWorkersHub from "@/pages/factory/workers-hub/FactoryWorkersHub";
import FactoryPayrollHub from "@/pages/factory/payroll-hub/FactoryPayrollHub";
import { renderPage, type RenderPageOptions } from "./pageHarness";

const access = (hiddenCostFields: string[] = []) => ({
  companyId: 1,
  hasFactoryAccess: true,
  fullAccess: true,
  pageKeys: [],
  hiddenCostFields,
});

function open(ui: React.ReactElement, route: string, options: Partial<RenderPageOptions> = {}) {
  window.history.replaceState(null, "", route);
  return renderPage(ui, {
    route,
    appMode: "factory",
    role: "Admin",
    factoryAccess: access(),
    ...options,
    api: (api) => {
      api.get("/api/factory/settings", {});
      api.get("/api/factory/workers", []);
      api.get("/api/factory/attendance", { workers: [], attendance: [] });
      options.api?.(api);
    },
  });
}

beforeEach(() => sessionStorage.clear());

it.each(["attendance", "report", "advances", "bonuses"])("opens the %s section from a deep link", async (tab) => {
  open(<FactoryWorkersHub />, `/factory/workers?tab=${tab}`);
  await waitFor(() => expect(screen.getByTestId(`tab-workers-${tab}`)).toHaveAttribute("aria-selected", "true"));
  expect(await screen.findAllByRole("tabpanel")).not.toHaveLength(0);
});

it("does not offer a section that Factory settings switch off", async () => {
  open(<FactoryWorkersHub />, "/factory/workers?tab=workers", {
    api: (api) => api.get("/api/factory/settings", { workersTabPayrollEnabled: false }),
  });
  await screen.findByTestId("tab-workers-attendance");
  expect(screen.queryByTestId("tab-workers-payroll")).not.toBeInTheDocument();
});

it("shows the restricted state when every worker section is hidden", async () => {
  open(<FactoryWorkersHub />, "/factory/workers", {
    factoryAccess: access(Object.values(FACTORY_WORKERS_HUB_TABS)),
  });
  expect(await screen.findByTestId("restricted-tabs-state")).toBeInTheDocument();
  expect(screen.queryByTestId("tabs-workers-section")).not.toBeInTheDocument();
});

it("switches the People hub between workers, employees and insurance", async () => {
  const page = open(<FactoryPayrollHub />, "/factory/payroll-hub?section=workers&tab=workers");
  await screen.findByTestId("tab-people-employees");
  for (const section of ["employees", "insurance", "workers"]) {
    await page.user.click(screen.getByTestId(`tab-people-${section}`));
    await waitFor(() => expect(window.location.search).toContain(`section=${section}`));
  }
});
