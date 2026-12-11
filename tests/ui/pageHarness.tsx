/**
 * The shared render harness for page and dialog tests.
 *
 *   const page = renderPage(<VoucherCreate />, {
 *     route: "/vouchers/new?type=payment",
 *     role: "Accountant",
 *     permissions: { "vouchers.create": true },
 *     currency: { base: "USD", display: "CFA", rate: 600 },
 *     api: (api) => api.get("/api/accounts", [cash, bank]),
 *   });
 *   await page.user.click(await screen.findByRole("button", { name: /save/i }));
 *   expect(page.api.callsTo("POST", "/api/vouchers")[0].body).toEqual({ ... });
 *
 * It mounts the screen inside the providers the authenticated shell gives it in
 * the app (client/src/App.tsx and AppHelpers.tsx), using the real ones wherever
 * they can run in jsdom:
 *   - the app's own QueryClient singleton, so the page's `queryClient.invalidate…`
 *     calls hit the cache it renders from; cleared before every render,
 *   - a wouter memory router, so `useParams`, `useSearch` and navigation work and
 *     `page.path()` shows where the screen sent the user,
 *   - `installFakeApi()` for the network, pre-loaded with the session endpoints,
 *   - the active company, role, location and legacy feature permissions,
 *   - the real language, date-format and currency providers,
 *   - the app's Toaster and TooltipProvider.
 *
 * After every test that called `renderPage`, axe-core scans what is on screen
 * (component rules; jsdom cannot judge layout) and fails the test on any
 * violation. A test that must tolerate a known violation passes
 * `axe: { disableRules: [...], reason: "..." }` so the exception is recorded.
 */
import React from "react";
import { afterEach } from "vitest";
import { cleanup, configure, render, type RenderResult } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { Router, Route } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { queryClient, resetCsrfToken, _testOnly_resetSessionExpired } from "@/lib/queryClient";
import {
  _testOnly_resetCompanyCacheScope,
  activateCompanyCacheScope,
  rememberVerifiedServerCompanyRevision,
} from "@/lib/companyCacheScope";
import { CompanyContext } from "@/contexts/CompanyContext";
import { LocationContext, type Location } from "@/contexts/LocationContext";
import { ApplicationLanguageProvider } from "@/contexts/ApplicationLanguageContext";
import { AppModeProvider } from "@/contexts/AppModeContext";
import { DateFormatProvider } from "@/contexts/DateFormatContext";
import { CurrencyProvider } from "@/contexts/CurrencyContext";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/toaster";
import { ConfirmHost } from "@/components/ConfirmHost";
import { installFakeApi, type FakeApi, type HttpMethod } from "./fakeApi";
import { expectNoAxeViolations } from "./axe";
import {
  buildSession,
  registerSessionRoutes,
  seedSessionCache,
  seedSessionStorage,
  type HarnessSession,
  type HarnessSessionOptions,
} from "./pageHarnessSession";

export { respond } from "./fakeApi";
export type { HarnessRole, HarnessCurrency } from "./pageHarnessSession";

export interface RenderPageOptions extends HarnessSessionOptions {
  /** URL the router starts at, query string included. Default "/". */
  route?: string;
  /** Route pattern to mount the screen under, for `useParams`. Default: any path. */
  path?: string;
  /** "factory" mounts under the Factory shell's mode. Default "erp". */
  appMode?: "erp" | "factory";
  /** Register the screen's API responses (and errors) before it mounts. */
  api?: (api: FakeApi) => void;
  /** Accessibility scan settings; the scan always runs. */
  axe?: { disableRules: string[]; reason: string };
  /** Mount the app's confirmation dialog host (App.tsx does), so confirmAction() can be answered. */
  confirmHost?: boolean;
}

export interface RenderedPage extends RenderResult {
  user: ReturnType<typeof userEvent.setup>;
  api: FakeApi;
  session: HarnessSession;
  /** Current router path (with query string), after any navigation the page did. */
  path: () => string;
  /** Request bodies sent to `method pattern`, in order. */
  sent: (method: HttpMethod, pattern: string | RegExp) => unknown[];
  /** Requests that changed data (anything but GET), for "nothing was sent" checks. */
  writes: () => Array<{ method: HttpMethod; path: string; body: unknown }>;
  setLocation: (location: Partial<Location> | null) => void;
}

// Full pages resolve several queries before they settle; under a loaded CI worker
// the 1 s default for findBy/waitFor is too tight. This only bounds polling.
configure({ asyncUtilTimeout: 4000 });

let pendingScan: NonNullable<RenderPageOptions["axe"]> | "default" | null = null;

afterEach(async () => {
  const scan = pendingScan;
  pendingScan = null;
  if (scan === null) return;
  try {
    await expectNoAxeViolations(document.body, scan === "default" ? {} : { disableRules: scan.disableRules });
  } finally {
    // A failed scan must not leave this screen mounted under the next test.
    cleanup();
  }
  // Large pages (800-bale scans, a 2,000-row capped retail report) take seconds to
  // scan: the capped report alone scans in about 16 s on an idle machine and longer
  // under coverage. A loaded worker must not time the scan out and leave the page
  // mounted under the next test. This bounds only waiting; every rule still runs.
}, 90_000);

function resetAppState(session: HarnessSession): void {
  queryClient.clear();
  _testOnly_resetSessionExpired();
  _testOnly_resetCompanyCacheScope();
  activateCompanyCacheScope(session.company.id);
  rememberVerifiedServerCompanyRevision(session.company.id, "test-revision");
  resetCsrfToken();
  seedSessionStorage(session);
  seedSessionCache(queryClient, session);
}

function splitRoute(route: string): { path: string; search: string } {
  const [path, search = ""] = route.split("?");
  return { path: path || "/", search };
}

export function renderPage(ui: React.ReactElement, options: RenderPageOptions = {}): RenderedPage {
  const session = buildSession(options);
  resetAppState(session);

  const api = installFakeApi();
  registerSessionRoutes(api, session);
  options.api?.(api);

  const { path: startPath, search } = splitRoute(options.route ?? "/");
  const memory = memoryLocation({ path: startPath, searchPath: search, record: true });
  let currentLocation = session.location;
  const companyValue = {
    selectedCompany: session.company,
    companies: [session.company],
    isLoading: false,
    isCheckingCompanySession: false,
    error: null,
    selectCompany: async () => true,
  };

  function Shell({ children }: { children: React.ReactNode }) {
    const [location, setLocation] = React.useState(currentLocation);
    controls.setLocation = (next) => {
      currentLocation = next === null ? null : ({ ...(location ?? {}), ...next } as Location);
      setLocation(currentLocation);
    };
    return (
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <ApplicationLanguageProvider>
            <CompanyContext.Provider value={companyValue}>
              <LocationContext.Provider value={{ selectedLocation: location, setSelectedLocation: setLocation }}>
                <AppModeProvider mode={options.appMode ?? "erp"}>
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
          <Toaster />
          {options.confirmHost ? <ConfirmHost /> : null}
        </TooltipProvider>
      </QueryClientProvider>
    );
  }

  const controls: { setLocation: (location: Partial<Location> | null) => void } = { setLocation: () => {} };
  pendingScan = options.axe ?? "default";
  const result = render(ui, { wrapper: Shell });
  const user = userEvent.setup({ delay: null });

  return {
    ...result,
    user,
    api,
    session,
    path: () => memory.history[memory.history.length - 1] ?? startPath,
    sent: (method, pattern) => api.callsTo(method, pattern).map((call) => call.body),
    writes: () =>
      api.calls
        .filter((call) => call.method !== "GET")
        .map((call) => ({ method: call.method, path: call.path, body: call.body })),
    setLocation: (location) => controls.setLocation(location),
  };
}
