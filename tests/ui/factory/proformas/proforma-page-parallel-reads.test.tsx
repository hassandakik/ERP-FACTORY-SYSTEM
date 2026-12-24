/**
 * The full-page proforma screens open their form only once the stock allocation
 * is loaded. The lists that form needs are requested together with the
 * allocation, and never for a role the page itself refuses.
 */
import React from "react";
import { screen, waitFor } from "@testing-library/react";
import { Route } from "wouter";
import FactoryStockAllocationV5CreateProforma from "@/pages/factory/stock-allocation-v5-proforma/FactoryStockAllocationV5CreateProforma";
import FactoryStockAllocationV5EditProforma from "@/pages/factory/stock-allocation-v5-proforma/FactoryStockAllocationV5EditProforma";
import { API } from "@/lib/api/endpoints";
import type { FakeHandler } from "../../fakeApi";
import { renderPage, respond, type HarnessRole } from "../../pageHarness";

const ALLOCATION = "/api/factory/v5/stock-allocation";
const PROFORMA = "/api/factory/customer-proformas/9";
const NEW = "/factory/stock-allocation-v5/proformas/new";
const EDIT = "/factory/stock-allocation-v5/proformas/9/edit";

function open(route: string, role: HarnessRole, customers: FakeHandler = []) {
  let answerAllocation: () => void = () => undefined;
  const page = renderPage(
    <>
      <Route path={NEW} component={FactoryStockAllocationV5CreateProforma} />
      <Route path="/factory/stock-allocation-v5/proformas/:id/edit" component={FactoryStockAllocationV5EditProforma} />
    </>,
    {
      appMode: "factory",
      route,
      role,
      api: (api) => {
        api.get(ALLOCATION, () => new Promise((resolve) => (answerAllocation = () => resolve({ rows: [], total: 0 }))));
        api.get(API.factory.customers.path, customers);
        api.get(API.factory.baleProducts.path, []);
        api.get(PROFORMA, { id: 9, companyId: 1, customerId: 5, name: "PF 9", destination: null, lines: [] });
      },
    }
  );
  const reads = (path: string) => page.api.callsTo("GET", path).length;
  return { ...page, reads, answerAllocation: () => answerAllocation() };
}

describe("Proforma pages", () => {
  it("read customers and products while the allocation is still loading, once", async () => {
    const page = open(NEW, "Admin");
    await waitFor(() => expect(page.reads(API.factory.baleProducts.path)).toBe(1));
    expect(page.reads(API.factory.customers.path)).toBe(1);
    expect(screen.getByTestId("page-v5-create-loading")).toBeInTheDocument();
    page.answerAllocation();
    await waitFor(() => expect(screen.queryByTestId("page-v5-create-loading")).toBeNull());
    expect(page.reads(API.factory.customers.path)).toBe(1);
    expect(page.reads(API.factory.baleProducts.path)).toBe(1);
  });

  it("stay quiet when an early read is refused and let the form ask again", async () => {
    const page = open(NEW, "Admin", respond(403, { message: "No access to customers" }));
    await waitFor(() => expect(page.reads(API.factory.customers.path)).toBe(1));
    expect(screen.queryByText("Some data could not be loaded")).toBeNull();
    page.answerAllocation();
    await waitFor(() => expect(page.reads(API.factory.customers.path)).toBeGreaterThan(1));
  });

  it("read the edited proforma together with the allocation", async () => {
    const page = open(EDIT, "Admin");
    await waitFor(() => expect(page.reads(PROFORMA)).toBe(1));
    expect(page.reads(API.factory.baleProducts.path)).toBe(1);
  });

  it("request nothing when Create Only opens a new proforma", async () => {
    const page = open(NEW, "Create Only");
    expect(await screen.findByTestId("page-v5-create-denied")).toBeInTheDocument();
    for (const path of [ALLOCATION, API.factory.customers.path, API.factory.baleProducts.path])
      expect(page.reads(path)).toBe(0);
  });

  it("request nothing when View Only opens the editor", async () => {
    const page = open(EDIT, "View Only");
    expect(await screen.findByTestId("page-v5-edit-denied")).toBeInTheDocument();
    for (const path of [ALLOCATION, PROFORMA, API.factory.baleProducts.path]) expect(page.reads(path)).toBe(0);
  });
});
