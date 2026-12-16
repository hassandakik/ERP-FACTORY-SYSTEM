/**
 * Daybook filters: each filter narrows the server request, the cost-center
 * filter follows the ERP Accounts grant, and the day can be stepped back and forward.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor } from "@testing-library/react";
import { renderPage } from "../pageHarness";
import Daybook from "@/pages/daybook/Daybook";
import { createDaybookFilters } from "@/pages/daybook/filterState";
import { ADMIN, DAY, daybookApi, page, voucher } from "./daybookFixtures";

const ROWS = [voucher(1, "Payment", "120.50"), voucher(3, "Journal", "300.00", { optional: true })];
const lastQuery = (view: ReturnType<typeof renderPage>) =>
  Object.fromEntries(
    defined(view.api.callsTo("GET", "/api/daybook").at(-1), "...callsTo('GET', '/api/daybook').at(-1)").query
  );

function open(role = "Admin", pageKeys: string[] | null = null) {
  return renderPage(<Daybook user={ADMIN} />, {
    route: "/daybook",
    role,
    api: daybookApi(page(ROWS), (api) => {
      api.get("/api/my-erp-pages", pageKeys ? { fullAccess: false, pageKeys } : { fullAccess: true, pageKeys: [] });
      api.get("/api/cost-centers", { costCenters: [{ id: 7, code: "CC-7", name: "Kitwe Branch" }] });
    }),
  });
}

async function choose(view: ReturnType<typeof renderPage>, label: string, option: string) {
  await view.user.click(screen.getByRole("combobox", { name: label }));
  await view.user.click(await screen.findByRole("option", { name: option }));
}

describe("Daybook filters", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, "");
  });

  it("send the chosen type, status and cost center to the server", async () => {
    const view = open();
    await screen.findAllByText("Payment desc 1");
    await choose(view, "Voucher type", "Journal");
    await waitFor(() => expect(lastQuery(view)).toMatchObject({ voucherType: "Journal", page: "1" }));
    await choose(view, "Status", "Only optional");
    await waitFor(() => expect(lastQuery(view)).toMatchObject({ voucherType: "Journal", statusFilter: "optional" }));
    await choose(view, "Cost center", "CC-7 — Kitwe Branch");
    await waitFor(() => expect(lastQuery(view)).toMatchObject({ costCenterId: "7" }));
    expect(lastQuery(view)).toMatchObject({ startDate: DAY, endDate: DAY });
    expect(view.writes()).toEqual([]);
  });

  it("hides historical OTW by default without exposing a toggle", async () => {
    const view = open();
    await screen.findAllByText("Payment desc 1");
    expect(lastQuery(view).hideHistoricalOtw).toBe("1");
    expect(screen.queryByTestId("daybook-show-historical-otw")).toBeNull();
    expect(screen.queryByText("Show historical transfers")).toBeNull();
    expect(view.writes()).toEqual([]);
  });

  it.each([
    ["erp", "/daybook"],
    ["properties", "/properties/daybook"],
  ] as const)("ignores a saved enabled historical-transfer filter in %s", async (companyType, route) => {
    const saved = createDaybookFilters();
    saved.filters.showHistoricalOtw = true;
    sessionStorage.setItem("erp-daybook-filters-v1:13", JSON.stringify({ version: 1, filters: saved }));
    const view = renderPage(<Daybook user={ADMIN} />, {
      route,
      company: { id: 13, companyType },
      api: daybookApi(page(ROWS)),
    });
    await screen.findAllByText("Payment desc 1");
    expect(screen.queryByTestId("daybook-show-historical-otw")).toBeNull();
    expect(screen.queryByText("Historical transfers shown")).toBeNull();
    expect(lastQuery(view).hideHistoricalOtw).toBe("1");
    expect(view.writes()).toEqual([]);
  });

  it("search by voucher number or description", async () => {
    const view = open();
    await screen.findAllByText("Payment desc 1");
    await view.user.type(screen.getByPlaceholderText("Voucher # or description..."), "PAY-1");
    await waitFor(() => expect(lastQuery(view).search).toBe("PAY-1"));
  });

  it("hide the cost-center filter without the ERP Accounts grant", async () => {
    const view = open("Admin", ["daybook"]);
    await screen.findAllByText("Payment desc 1");
    expect(screen.queryByRole("combobox", { name: "Cost center" })).toBeNull();
    expect(view.api.callsTo("GET", "/api/cost-centers")).toEqual([]);
  });

  it("hide the cost-center filter from roles that cannot see allocations", async () => {
    const view = open("Accountant");
    await screen.findAllByText("Payment desc 1");
    expect(screen.queryByRole("combobox", { name: "Cost center" })).toBeNull();
    expect(view.api.callsTo("GET", "/api/cost-centers")).toEqual([]);
  });
});
