/**
 * Factory screens forget a selection made in one company when the user
 * switches company: the open transporter statement closes back to the new
 * company's list (its account picker loads only when a dialog opens, keyed by
 * company), and the customer-logos picker empties so the old customer's
 * logos are no longer shown or managed under the new company. The screens are
 * mounted in the app's real providers with a company the test can switch.
 */
import { ConfirmHost } from "@/components/ConfirmHost";
import React from "react";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { afterEach, describe, expect, it } from "vitest";
import { queryClient } from "@/lib/queryClient";
import { activateCompanyCacheScope } from "@/lib/companyCacheScope";
import { CompanyContext } from "@/contexts/CompanyContext";
import { ApplicationLanguageProvider } from "@/contexts/ApplicationLanguageContext";
import { AppModeProvider } from "@/contexts/AppModeContext";
import { DateFormatProvider } from "@/contexts/DateFormatContext";
import { CurrencyProvider } from "@/contexts/CurrencyContext";
import { TooltipProvider } from "@/components/ui/tooltip";
import { installFakeApi } from "./fakeApi";
import { buildSession, registerSessionRoutes, seedSessionCache, seedSessionStorage } from "./pageHarnessSession";

const companyA = buildSession({ company: { id: 71, name: "Factory A", companyType: "factory" } });
const companyB = buildSession({ company: { id: 72, name: "Factory B", companyType: "factory" } });

function mount(screenElement: React.ReactElement, routes: (api: ReturnType<typeof installFakeApi>) => void) {
  queryClient.clear();
  activateCompanyCacheScope(companyA.company.id);
  seedSessionStorage(companyA);
  seedSessionCache(queryClient, companyA);
  const api = installFakeApi();
  registerSessionRoutes(api, companyA);
  routes(api);
  let switchTo: (company: typeof companyA.company) => void = () => {};
  function Shell() {
    const [company, setCompany] = React.useState(companyA.company);
    switchTo = setCompany;
    const value = {
      selectedCompany: company,
      companies: [companyA.company, companyB.company],
      isLoading: false,
      isCheckingCompanySession: false,
      error: null,
      selectCompany: async () => true,
    };
    const memory = React.useMemo(() => memoryLocation({ path: "/factory", record: true }), []);
    return (
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <ApplicationLanguageProvider>
            <CompanyContext.Provider value={value as never}>
              <AppModeProvider mode="factory">
                <DateFormatProvider>
                  <CurrencyProvider>
                    <Router hook={memory.hook}>{screenElement}</Router>
                  </CurrencyProvider>
                </DateFormatProvider>
              </AppModeProvider>
            </CompanyContext.Provider>
          </ApplicationLanguageProvider>
          <ConfirmHost />
        </TooltipProvider>
      </QueryClientProvider>
    );
  }
  render(<Shell />);
  return {
    api,
    switchCompany: () =>
      act(() => {
        activateCompanyCacheScope(companyB.company.id);
        switchTo(companyB.company);
      }),
  };
}

afterEach(() => cleanup());

describe("Factory selections reset on a company switch", () => {
  it("closes an open transporter statement", async () => {
    const { default: FactoryTransporters } = await import("@/pages/factory/transporters/FactoryTransporters");
    const { api, switchCompany } = mount(<FactoryTransporters />, (fake) => {
      fake.get("/api/factory/transporters", [
        { id: 5, companyId: 71, name: "Atlas Haulage", phone: null, totalCharged: 0, totalPaid: 0, outstanding: 0 },
      ]);
      fake.get("/api/factory/transporters/5", {
        id: 5,
        name: "Atlas Haulage",
        phone: null,
        totalCharged: 0,
        totalPaid: 0,
        outstanding: 0,
        transactions: [],
      });
    });
    const user = userEvent.setup();
    await user.click(await screen.findByTestId("row-transporter-5"));
    expect(await screen.findByTestId("button-back-transporters")).toBeInTheDocument();

    // The account picker loads only once a charge dialog opens, for this company.
    expect(api.callsTo("GET", "/api/factory/transporter-accounts")).toHaveLength(0);
    await user.click(screen.getByTestId("button-record-charge"));
    await waitFor(() => expect(api.callsTo("GET", "/api/factory/transporter-accounts")).not.toHaveLength(0));
    const accountKeys = queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey)
      .filter((key) => key[0] === "/api/factory/transporter-accounts");
    expect(accountKeys).toEqual([["/api/factory/transporter-accounts", companyA.company.id]]);
    await user.keyboard("{Escape}");

    api.get("/api/factory/transporters", [
      { id: 9, companyId: 72, name: "Beta Freight", phone: null, totalCharged: 0, totalPaid: 0, outstanding: 0 },
    ]);
    switchCompany();
    expect(await screen.findByTestId("row-transporter-9")).toBeInTheDocument();
    expect(screen.queryByTestId("button-back-transporters")).not.toBeInTheDocument();
  });

  it("empties the customer-logos picker", async () => {
    const { default: CustomerLogosSettings } = await import("@/pages/factory/CustomerLogosSettings");
    const { api, switchCompany } = mount(<CustomerLogosSettings />, (fake) => {
      fake.get("/api/factory/customers", [{ id: 3, legalName: "Acme Trading", code: "ACME", active: true }]);
      fake.get("/api/factory/customers/3/logos", [{ id: 41, name: "Acme logo" }]);
    });
    const user = userEvent.setup();
    await user.click(await screen.findByTestId("select-logo-customer"));
    await user.click(await screen.findByRole("option", { name: /Acme Trading/ }));
    expect(screen.getByTestId("select-logo-customer")).toHaveTextContent("Acme Trading");

    expect(await screen.findByTestId("row-logo-41")).toBeInTheDocument();
    expect(screen.getByTestId("button-upload-logo")).toBeInTheDocument();

    // Removing a logo refreshes this customer's list.
    api.delete("/api/factory/customer-logos/41", { success: true });
    api.get("/api/factory/customers/3/logos", []);
    await user.click(screen.getByTestId("button-delete-logo-41"));
    await user.click(await screen.findByTestId("button-confirm-confirm"));
    await waitFor(() => expect(screen.queryByTestId("row-logo-41")).not.toBeInTheDocument());
    const logoReads = api.callsTo("GET", "/api/factory/customers/3/logos").length;
    expect(logoReads).toBe(2);

    // Company B: the old customer's logos are no longer shown or managed.
    api.get("/api/factory/customers", [{ id: 8, legalName: "Beta Imports", code: "BETA", active: true }]);
    switchCompany();
    await waitFor(() => expect(screen.queryByTestId("row-logo-41")).not.toBeInTheDocument());
    // No customer stays selected, so nothing can be uploaded to the old customer.
    expect(screen.queryByTestId("button-upload-logo")).not.toBeInTheDocument();
    expect(screen.getByTestId("select-logo-customer")).not.toHaveTextContent("Acme Trading");
    // The old company's customer is never requested under the new company.
    await waitFor(() => expect(api.callsTo("GET", "/api/factory/customers").length).toBeGreaterThan(1));
    expect(api.callsTo("GET", "/api/factory/customers/3/logos")).toHaveLength(logoReads);
  });

  it("clears Factory Daybook column rules and shows the new company's complete day", async () => {
    const { default: FactoryDaybook } = await import("@/pages/factory/daybook/FactoryDaybook");
    const day = "2026-10-14";
    window.history.replaceState(null, "", "/factory/daybook");
    sessionStorage.setItem(
      "factory-daybook-ui-state",
      JSON.stringify({ periodFilter: { fromDate: day, toDate: day, preset: "custom" } })
    );
    const entry = (id: number, companyId: number, txType: string, currencyCode: string) => ({
      id,
      companyId,
      txDate: day,
      txType,
      description: `Entry ${id}`,
      currencyCode,
      amountCurrency: "4",
      amountUsd: "4",
      fxRateToUsd: "1",
      optional: false,
      createdBy: null,
      referenceId: null,
      referenceTable: null,
      metaJson: null,
      createdAt: day,
    });
    const page = (items: unknown[]) => ({ items, total: items.length, page: 1, totalPages: 1, limit: 250 });
    const { api, switchCompany } = mount(<FactoryDaybook />, (fake) => {
      fake.get("/api/my-erp-pages", { hiddenErpCostFields: [] });
      fake.get("/api/factory/daybook", page([entry(1, 71, "PAYMENT", "USD"), entry(2, 71, "RECEIPT", "EUR")]));
    });
    const user = userEvent.setup();
    expect(await screen.findByTestId(`row-condensed-${day}-RECEIPT`)).toBeInTheDocument();
    await user.click(screen.getByTestId("factory-daybook-desktop-type"));
    const filter = within(await screen.findByRole("dialog", { name: "Type column filter" }));
    await user.click(filter.getByRole("button", { name: "Deselect all" }));
    await user.click(await filter.findByRole("checkbox", { name: "Payment" }));
    await user.click(filter.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(screen.queryByTestId(`row-condensed-${day}-RECEIPT`)).not.toBeInTheDocument());

    api.get("/api/factory/my-access", { companyId: 72, hasFactoryAccess: true, hiddenCostFields: [] });
    api.get("/api/factory/daybook", page([entry(3, 72, "PAYMENT", "USD"), entry(4, 72, "RECEIPT", "EUR")]));
    switchCompany();
    // Company B's receipt is shown: the Payment-only rule from company A did not follow the switch.
    expect(await screen.findByTestId(`row-condensed-${day}-RECEIPT`)).toBeInTheDocument();
    expect(screen.getByTestId(`row-condensed-${day}-PAYMENT`)).toBeInTheDocument();
    const separator = within(screen.getByTestId(`row-date-${day}`));
    expect(separator.getByText("$4")).toBeInTheDocument();
    expect(separator.getByText("€4")).toBeInTheDocument();
  });

  it("clears Factory Location Inventory column rules", async () => {
    const { default: FactoryLocationInventory } =
      await import("@/pages/factory/factorylocationinventory/FactoryLocationInventory");
    window.history.replaceState(null, "", "/factory/location-inventory");
    window.localStorage.clear();
    const product = (productId: number, productName: string, category: string) => ({
      productId,
      productName,
      articleCode: `A-${productId}`,
      categoryId: productId,
      category,
      baleCount: 2,
      loadingCount: 0,
      totalWeight: 80,
      totalCost: 10,
      productionPrice: 5,
      sellingPrice: "6",
    });
    const stock = [product(7, "Shirts", "Tops"), product(8, "Pants", "Bottoms")];
    const { api, switchCompany } = mount(<FactoryLocationInventory />, (fake) => {
      fake.get("/api/locations", [{ id: 11, name: "Main", code: "MN" }]);
      fake.get("/api/factory/location-inventory/11", stock);
      fake.get("/api/factory/location-inventory/11/available", stock);
      fake.get("/api/factory/bale-products", []);
      fake.get("/api/factory/categories", []);
    });
    const user = userEvent.setup();
    await user.click(await screen.findByTestId("row-location-11"));
    await screen.findByTestId("row-product-8");
    await user.click(screen.getByTestId("factory-owned-regular-desktop-category"));
    const filter = within(await screen.findByRole("dialog", { name: "Category column filter" }));
    await user.click(filter.getByRole("button", { name: "Deselect all" }));
    await user.click(await filter.findByRole("checkbox", { name: "Tops" }));
    await user.click(filter.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(screen.queryByTestId("row-product-8")).not.toBeInTheDocument());

    const next = [product(17, "Coats", "Tops"), product(18, "Skirts", "Bottoms")];
    api.get("/api/locations", [{ id: 11, name: "Main", code: "MN" }]);
    api.get("/api/factory/location-inventory/11", next);
    api.get("/api/factory/location-inventory/11/available", next);
    api.get("/api/factory/my-access", { companyId: 72, hasFactoryAccess: true, hiddenCostFields: [] });
    switchCompany();
    await waitFor(() => expect(screen.queryByTestId("row-product-7")).not.toBeInTheDocument());
    // The open location reloads Company B's stock.
    expect(await screen.findByTestId("row-product-17", {}, { timeout: 4000 })).toBeInTheDocument();
    // Company B's Bottoms product is shown: the Tops-only rule from company A did not follow the switch.
    expect(screen.getByTestId("row-product-18")).toBeInTheDocument();
  });
});
