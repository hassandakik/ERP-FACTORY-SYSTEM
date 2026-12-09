/**
 * Cold start after sign-in: the shell's startup reads (user, companies,
 * language, preferences, Christmas Mode, company, company settings, ERP page
 * access) arrive in ONE GET /api/bootstrap. The real query options, providers
 * and hooks the shell uses then find their data under their usual keys and
 * make no request of their own. When the bootstrap is unavailable (an older
 * server, no company yet) every individual endpoint is still used, so the
 * same tree makes one request per endpoint; a 401 still means signed out.
 */
import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vitest";

import { erpPageAccessQueryOptions } from "@/app/erpAccessQuery";
import { ApplicationLanguageProvider } from "@/contexts/ApplicationLanguageContext";
import { DateFormatProvider } from "@/contexts/DateFormatContext";
import { authenticatedUserQueryOptions, userCompaniesQueryOptions } from "@/contracts/sessionQueryContracts";
import { useChristmasMode } from "@/hooks/useChristmasMode";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { queryClient } from "@/lib/queryClient";
import { stableSettingsQueryPolicy } from "@/lib/queryPolicies";
import { sessionKeys } from "@/lib/queryKeys";
import { installFakeApi, respond, type FakeApi } from "./fakeApi";

const COMPANY_ID = 7;
const user = { id: "u1", username: "rania", role: "Admin", currentRole: "Admin", currentCompanyId: COMPANY_ID };
const parts = {
  companies: [{ id: 1, userId: "u1", companyId: COMPANY_ID, role: "Admin", companyName: "Acme", companyType: "erp" }],
  languagePreference: { preferredLanguage: "en" },
  userPreferences: { dateFormat: "DD/MM/YYYY" },
  christmasMode: { enabled: false, available: false, preferenceEnabled: false, visuals: null },
  company: { id: COMPANY_ID, name: "Acme", baseCurrency: "USD", displayCurrency: "none" },
  companySettings: { companyId: COMPANY_ID, timezone: "Africa/Accra" },
  erpPages: { pageKeys: ["daybook"], fullAccess: true, hiddenErpCostFields: [] },
};

const STARTUP_ENDPOINTS = [
  "/api/auth/me",
  "/api/user/companies",
  "/api/language-preference",
  "/api/user-preferences",
  "/api/seasonal/christmas-mode",
  `/api/companies/${COMPANY_ID}`,
  "/api/company-settings",
  "/api/my-erp-pages",
];

function registerIndividualEndpoints(api: FakeApi) {
  api.get("/api/auth/me", user);
  api.get("/api/user/companies", parts.companies);
  api.get("/api/language-preference", parts.languagePreference);
  api.get("/api/user-preferences", parts.userPreferences);
  api.get("/api/seasonal/christmas-mode", parts.christmasMode);
  api.get("/api/companies/:id", parts.company);
  api.get("/api/company-settings", parts.companySettings);
  api.get("/api/my-erp-pages", parts.erpPages);
}

/** The startup consumers, with the options the shell's screens use. */
function ShellReads({ companyId }: { companyId: number }) {
  const companies = useQuery(userCompaniesQueryOptions());
  const preferences = useUserPreferences();
  const christmas = useChristmasMode();
  const company = useQuery({ queryKey: sessionKeys.company(companyId) });
  const settings = useQuery({ queryKey: sessionKeys.companySettings(companyId), ...stableSettingsQueryPolicy });
  const pages = useQuery(erpPageAccessQueryOptions(companyId, true));
  const ready =
    companies.data && preferences.prefs && christmas && company.data && settings.data && pages.data
      ? "ready"
      : "loading";
  return <div data-testid="shell">{ready}</div>;
}

function StartupRoot() {
  const { data, isLoading } = useQuery(authenticatedUserQueryOptions());
  if (isLoading) return <div data-testid="shell">auth</div>;
  if (!data) return <div data-testid="shell">signed-out</div>;
  return (
    <ApplicationLanguageProvider>
      <DateFormatProvider>
        <ShellReads companyId={COMPANY_ID} />
      </DateFormatProvider>
    </ApplicationLanguageProvider>
  );
}

function startupGets(api: FakeApi): string[] {
  return api.calls.filter((call) => call.method === "GET").map((call) => call.path);
}

async function renderStartup(expected: string) {
  render(
    <QueryClientProvider client={queryClient}>
      <StartupRoot />
    </QueryClientProvider>
  );
  await waitFor(() => expect(screen.getByTestId("shell").textContent).toBe(expected));
  // Let any late mount effects issue the requests they would make.
  await new Promise((resolve) => setTimeout(resolve, 50));
}

afterEach(() => {
  cleanup();
  queryClient.clear();
});

describe("startup bootstrap", () => {
  it("loads the shell with one bootstrap request instead of one request per endpoint", async () => {
    const api = installFakeApi();
    registerIndividualEndpoints(api);
    api.get("/api/bootstrap", { user, companyId: COMPANY_ID, ...parts });

    await renderStartup("ready");

    const gets = startupGets(api);
    expect(gets.filter((path) => path === "/api/bootstrap")).toHaveLength(1);
    expect(gets.filter((path) => STARTUP_ENDPOINTS.includes(path))).toEqual([]);
    expect(queryClient.getQueryData(sessionKeys.companySettings(COMPANY_ID))).toEqual(parts.companySettings);
  });

  it("falls back to every individual endpoint when the bootstrap is unavailable", async () => {
    const api = installFakeApi();
    registerIndividualEndpoints(api);
    api.get("/api/bootstrap", respond(404, { code: "API_ROUTE_NOT_FOUND" }));

    await renderStartup("ready");

    const requested = startupGets(api).filter((path) => STARTUP_ENDPOINTS.includes(path));
    expect([...new Set(requested)].sort()).toEqual([...STARTUP_ENDPOINTS].sort());
  });

  it("treats a 401 from the bootstrap as signed out without asking anything else", async () => {
    const api = installFakeApi();
    registerIndividualEndpoints(api);
    api.get("/api/bootstrap", respond(401, { message: "Unauthorized" }));

    await renderStartup("signed-out");

    expect(startupGets(api)).toEqual(["/api/bootstrap"]);
  });
});
