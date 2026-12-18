import React from "react";
import { cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { AppModeProvider } from "@/contexts/AppModeContext";
import { ApplicationLanguageProvider } from "@/contexts/ApplicationLanguageContext";
import { CompanyContext } from "@/contexts/CompanyContext";
import type { Company } from "@/contexts/useCompanySelectionState";
import { API } from "@/lib/api/endpoints";
import { useSettingsState } from "@/pages/settings/useSettingsState";
import { APPLICATION_LANGUAGE_STORAGE_KEY } from "@shared/applicationLanguageContract";

const pages = ["sessions-hub", "scheduled-whatsapp-messages", "recurring-journals", "pos-setup"];

function renderSettings(role: string, mode: "erp" | "factory", section: string) {
  window.history.replaceState(null, "", `/settings?section=${section}`);
  const company: Company = { id: 7, code: "TST", name: "Test Co", active: true, companyType: "erp", role };
  const companyContext: React.ContextType<typeof CompanyContext> = {
    selectedCompany: company,
    companies: [company],
    isLoading: false,
    isCheckingCompanySession: false,
    error: null,
    selectCompany: async () => true,
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData([API.companies.list.path], [company]);
  client.setQueryData([API.auth.me.path], { id: "u1", role: "Admin", currentRole: role });
  const memory = memoryLocation({ path: "/settings" });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>
      <ApplicationLanguageProvider>
        <AppModeProvider mode={mode}>
          <CompanyContext.Provider value={companyContext}>
            <Router hook={memory.hook}>{children}</Router>
          </CompanyContext.Provider>
        </AppModeProvider>
      </ApplicationLanguageProvider>
    </QueryClientProvider>
  );
  return renderHook(() => useSettingsState(), { wrapper }).result.current;
}

const menuKeys = (state: ReturnType<typeof useSettingsState>) =>
  state.visibleSidebarGroups.flatMap((group) => group.items.map((item) => item.key));

beforeEach(() => window.localStorage.setItem(APPLICATION_LANGUAGE_STORAGE_KEY, "en"));

afterEach(() => {
  cleanup();
  window.localStorage.removeItem(APPLICATION_LANGUAGE_STORAGE_KEY);
  window.history.replaceState(null, "", "/");
});

describe("Settings menu and section links", () => {
  it.each(["Admin", "Developer", "Owner", "Employee"])("uses the active %s role", (role) => {
    const allowed = ["Admin", "Developer"].includes(role);
    for (const page of [...pages, "data-tools"]) {
      const state = renderSettings(role, "erp", page);
      const expected = page === "data-tools" ? role === "Developer" : allowed;
      expect(menuKeys(state).includes(page)).toBe(expected);
      expect(state.activeSection).toBe(expected ? page : "users-permissions");
      cleanup();
    }
  });

  it("keeps POS Setup out of Factory mode", () => {
    const state = renderSettings("Admin", "factory", "pos-setup");
    expect(menuKeys(state)).not.toContain("pos-setup");
    expect(state.activeSection).toBe("users-permissions");
  });
});
