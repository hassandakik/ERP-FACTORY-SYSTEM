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
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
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
  let switchTo: (company: typeof companyA.company) => void = () => undefined;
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
});
