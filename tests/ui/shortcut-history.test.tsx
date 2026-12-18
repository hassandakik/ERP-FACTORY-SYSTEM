import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { factoryPartiesAndAdminRoutes } from "@/components/FactoryPartiesAndAdminRoutes";
import { useLocation, Switch } from "wouter";
import { installErpNavigationHistory } from "@/lib/erp-navigation-history";
import { ErpRoutes } from "@/routes/ErpRoutes";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CompanyContext, type Company } from "@/contexts/CompanyContext";
import { erpPageAccessQueryOptions } from "@/app/erpAccessQuery";

const company: Company = { id: 7, code: "QA", name: "Sandbox", companyType: "erp", active: true };
const session = {
  selectedCompany: company,
  companies: [company],
  isLoading: false,
  isCheckingCompanySession: false,
  error: null,
  selectCompany: () => Promise.resolve(false),
};

// Mount the real route declarations, stopping before a destination fetches data.
function Shortcut({ path }: { path: string }) {
  const [location] = useLocation();
  if (path === "/factory/bale-ledger" && location === path) {
    return (
      <Switch>
        {[
          factoryPartiesAndAdminRoutes({
            user: { id: 1, username: "qa", role: "Developer" },
            myAccess: { fullAccess: true },
            factoryDefaultPage: "/factory",
            isDeveloper: true,
            isAdminOrDev: true,
            isAdminOwnerOrDev: true,
          }),
        ]}
      </Switch>
    );
  }
  return location === path ? <ErpRoutes user={{ role: "Developer" }} /> : null;
}

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

it.each([
  ["/factory/bale-ledger", "/factory/others?tab=product-comparison"],
  ["/location-inventory", "/inventory?tab=by-location"],
  ["/stock-items", "/stock?tab=items"],
  ["/stock-otw", "/inventory?tab=on-the-way"],
  ["/sold-containers", "/containers"],
  ["/suppliers", "/parties?tab=suppliers"],
  ["/customers", "/parties?tab=customers"],
  ["/stock-query", "/stock?tab=query"],
  ["/offload-item-search", "/stock?tab=offload"],
  ["/stock-transfers", "/sales-tools?tab=transfers"],
  ["/pos-daybook", "/sales-tools?tab=daybook"],
  ["/pos-price-list", "/sales-tools?tab=pricelist"],
  ["/price-list", "/sales-tools?tab=pricelist"],
  ["/factory-production", "/factory/raw-stock"],
  ["/bales", "/factory/raw-stock"],
  ["/production-bales", "/factory/stock-entry"],
  ["/bale-products", "/factory/bale-products"],
  ["/sp/migration", "/sp/setup"],
  ["/sp/gc-migration", "/sp/setup"],
])("replaces %s with %s without losing the original Back target", (path, destination) => {
  const origin = "/help-training?section=stock#guide";
  window.history.replaceState(null, "", origin);
  const uninstall = installErpNavigationHistory("test:company");
  try {
    window.history.pushState(null, "", path);
    const length = window.history.length;
    const client = new QueryClient();
    client.setQueryData(erpPageAccessQueryOptions(company.id, true).queryKey, { fullAccess: true, pageKeys: [] });
    render(
      <QueryClientProvider client={client}>
        <CompanyContext.Provider value={session}>
          <Shortcut path={path} />
        </CompanyContext.Provider>
      </QueryClientProvider>
    );
    expect(window.location.pathname + window.location.search).toBe(destination);
    expect(window.history.length).toBe(length);
    expect(window.history.state).toMatchObject({ __erpNavigation: { from: origin, depth: 1 } });
  } finally {
    uninstall();
  }
});
