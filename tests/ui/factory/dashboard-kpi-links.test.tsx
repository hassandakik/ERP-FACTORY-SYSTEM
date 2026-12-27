/** Factory dashboard cards: where each one goes, and who sees it as a plain figure. */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import FactoryDashboard from "@/pages/factory/dashboard/FactoryDashboard";
import { renderPage, type RenderPageOptions } from "../pageHarness";
import { openInvoices } from "./invoices/invoiceListPage";

const open = (options: RenderPageOptions = {}) =>
  renderPage(<FactoryDashboard />, {
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (api) => {
      api.get("/api/factory/dashboard", {
        waste: { totalKg: 12.5, breakdown: [{ wasteType: "GARBAGE", kg: 12.5 }] },
        workers: { active: 7, attendanceToday: 6 },
        containers: { loaded: 4 },
      });
      api.get("/api/factory/dashboard-kpis", { balesDetail: [] });
      api.get("/api/factory/containers", []);
      options.api?.(api);
    },
  });
const card = (name: string) => screen.getByTestId(`card-stat-${name}`);

afterEach(() => window.history.replaceState(null, "", "/"));

describe("Factory dashboard cards", () => {
  it.each([
    ["waste", "/factory/intelligence/production-hub?section=waste&date=2026-06-10"],
    ["loaded-containers", "/factory/invoicing?tab=invoices&status=all"],
    ["active-workers", "/factory/payroll-hub?section=workers&tab=workers"],
    ["attendance", "/factory/payroll-hub?section=workers&tab=attendance&date=2026-06-10"],
  ])("opens the page behind %s", async (name, url) => {
    // The waste page is for developers; the other three open for an Admin too (below).
    const page = open({ role: "Developer" });
    fireEvent.change(await screen.findByTestId("input-date"), { target: { value: "2026-06-10" } });
    await waitFor(() => expect(card(name).closest("[role=button]")).not.toBeNull());
    await page.user.click(card(name));
    expect(page.path()).toBe(url);
  });

  it("keeps Waste a plain figure for an Admin, who may not open the waste page", async () => {
    open();
    await screen.findByTestId("card-stat-waste");
    for (const name of ["loaded-containers", "active-workers", "attendance"])
      await waitFor(() => expect(card(name).closest("[role=button]")).not.toBeNull());
    expect(card("waste").closest("[role=button]")).toBeNull();
    expect(card("waste")).toHaveTextContent("12.5 kg");
  });

  it("leaves a card plain when its page or tab is hidden from the user", async () => {
    open({
      factoryAccess: {
        companyId: 1,
        hasFactoryAccess: true,
        fullAccess: true,
        pageKeys: [],
        hiddenCostFields: ["hide_tab_workers_attendance", "hide_invoicing_invoices_tab"],
      },
    });
    await screen.findByTestId("card-stat-waste");
    await waitFor(() => expect(card("active-workers").closest("[role=button]")).not.toBeNull());
    expect(card("attendance").closest("[role=button]")).toBeNull();
    expect(card("loaded-containers").closest("[role=button]")).toBeNull();
  });

  it("opens invoices on every status from the link", async () => {
    window.history.replaceState(null, "", "/factory/invoicing?tab=invoices&status=all");
    openInvoices();
    const all = await screen.findByTestId("button-filter-all");
    // The chosen status is the one drawn as filled; Loading is the page's own default.
    await waitFor(() => expect(all.className).toContain("bg-secondary"));
    expect(screen.getByTestId("button-filter-loading").className).toContain("border");
    expect(window.location.search).toBe("?tab=invoices");
  });
});
