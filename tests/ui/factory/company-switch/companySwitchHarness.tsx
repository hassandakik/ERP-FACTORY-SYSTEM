/**
 * Mounts a Factory screen (or one of its hooks) in the app's real providers
 * with a selected company the test can switch, the way the switch-reset tests
 * in tests/ui/factory-company-switch-reset.test.tsx do. The fake server keeps
 * its own "session company": reads answered with `perCompany(...)` return the
 * rows of whichever company the server session is on when the request lands,
 * so a screen that keeps showing company A's rows after a switch, or never asks
 * again, is visible in the test.
 */
import React from "react";
import { act, render, renderHook } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { Router, Route } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { queryClient, resetCsrfToken, _testOnly_resetSessionExpired } from "@/lib/queryClient";
import {
  _testOnly_resetCompanyCacheScope,
  activateCompanyCacheScope,
  rememberVerifiedServerCompanyRevision,
} from "@/lib/companyCacheScope";
import { CompanyContext, type Company } from "@/contexts/CompanyContext";
import { LocationContext } from "@/contexts/LocationContext";
import { ApplicationLanguageProvider } from "@/contexts/ApplicationLanguageContext";
import { AppModeProvider } from "@/contexts/AppModeContext";
import { DateFormatProvider } from "@/contexts/DateFormatContext";
import { CurrencyProvider } from "@/contexts/CurrencyContext";
import { TooltipProvider } from "@/components/ui/tooltip";
import { installFakeApi, type FakeApi, type FakeHandler } from "../../fakeApi";
import { factoryFullAccess } from "../../pageMocks";
import {
  buildSession,
  registerSessionRoutes,
  seedSessionCache,
  seedSessionStorage,
  type HarnessRole,
} from "../../pageHarnessSession";

export const COMPANY_A = 71;
export const COMPANY_B = 72;

export interface FakeServer {
  /** The company the server-side session is on; follows `switchCompany()`. */
  companyId: number;
}

export interface CompanySwitchOptions {
  route?: string;
  /** Route pattern, for screens that read `useParams`. */
  path?: string;
  /** /api/factory/my-access answer for a company. Default: full access naming that company. */
  access?: (companyId: number) => FakeHandler;
  api?: (api: FakeApi, server: FakeServer) => void;
  /** Signed-in role. Default: the session builder's Admin. */
  role?: HarnessRole;
  /** Type of both companies. Default: factory. */
  companyType?: Company["companyType"];
}

/** A read whose answer depends on the server session's company. */
export function perCompany(server: FakeServer, byCompany: Record<number, FakeHandler>): FakeHandler {
  return async (request) => {
    const handler = byCompany[server.companyId];
    return typeof handler === "function" ? handler(request) : handler;
  };
}

export const fullAccessFor = (companyId: number) => ({
  ...factoryFullAccess(),
  companyId,
  companyName: `Factory ${companyId}`,
});

function companyRecord(id: number, role?: HarnessRole, companyType: Company["companyType"] = "factory"): Company {
  return { ...buildSession({ role, company: { id, name: `Factory ${id}`, companyType } }).company };
}

function setup(options: CompanySwitchOptions) {
  const session = buildSession({
    role: options.role,
    company: { id: COMPANY_A, name: `Factory ${COMPANY_A}`, companyType: options.companyType ?? "factory" },
  });
  queryClient.clear();
  _testOnly_resetSessionExpired();
  _testOnly_resetCompanyCacheScope();
  activateCompanyCacheScope(COMPANY_A);
  rememberVerifiedServerCompanyRevision(COMPANY_A, "test-revision");
  resetCsrfToken();
  seedSessionStorage(session);
  seedSessionCache(queryClient, session);

  const server: FakeServer = { companyId: COMPANY_A };
  const api = installFakeApi();
  registerSessionRoutes(api, session);
  const access = options.access ?? fullAccessFor;
  api.get("/api/factory/my-access", async (request) => {
    const handler = access(server.companyId);
    return typeof handler === "function" ? handler(request) : handler;
  });
  options.api?.(api, server);

  const companies = [
    companyRecord(COMPANY_A, options.role, options.companyType),
    companyRecord(COMPANY_B, options.role, options.companyType),
  ];
  const [startPath, search = ""] = (options.route ?? "/factory").split("?");
  const memory = memoryLocation({ path: startPath, searchPath: search, record: true });
  const controls: { setCompany: (company: Company) => void } = { setCompany: () => undefined };

  function Shell({ children }: { children: React.ReactNode }) {
    const [company, setCompany] = React.useState(companies[0]);
    controls.setCompany = setCompany;
    const value = {
      selectedCompany: company,
      companies,
      isLoading: false,
      isCheckingCompanySession: false,
      error: null,
      selectCompany: async () => true,
    };
    return (
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <ApplicationLanguageProvider>
            <CompanyContext.Provider value={value}>
              <LocationContext.Provider value={{ selectedLocation: null, setSelectedLocation: () => undefined }}>
                <AppModeProvider mode="factory">
                  <DateFormatProvider>
                    <CurrencyProvider>
                      <Router hook={memory.hook} searchHook={memory.searchHook}>
                        {options.path ? <Route path={options.path}>{children}</Route> : children}
                      </Router>
                    </CurrencyProvider>
                  </DateFormatProvider>
                </AppModeProvider>
              </LocationContext.Provider>
            </CompanyContext.Provider>
          </ApplicationLanguageProvider>
        </TooltipProvider>
      </QueryClientProvider>
    );
  }

  /** The user picks company B: the server session moves first, then the app adopts it. */
  const switchCompany = () =>
    act(() => {
      server.companyId = COMPANY_B;
      activateCompanyCacheScope(COMPANY_B);
      rememberVerifiedServerCompanyRevision(COMPANY_B, "test-revision-b");
      controls.setCompany(companies[1]);
    });

  return { api, server, Shell, switchCompany };
}

export function renderWithCompanySwitch(ui: React.ReactElement, options: CompanySwitchOptions = {}) {
  const { Shell, ...rest } = setup(options);
  return { ...render(ui, { wrapper: Shell }), ...rest };
}

export function renderHookWithCompanySwitch<T>(hook: () => T, options: CompanySwitchOptions = {}) {
  const { Shell, ...rest } = setup(options);
  return { ...renderHook(hook, { wrapper: Shell }), ...rest };
}
