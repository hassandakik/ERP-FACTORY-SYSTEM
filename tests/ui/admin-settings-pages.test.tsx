/**
 * Settings menu and section links follow the active company role: the real
 * Settings state hook renders inside the real app-mode, company, language and
 * query providers, and a `?section=` link opens a page only when the role may
 * see it (otherwise the hub falls back to Users & Permissions).
 */
import type { ReactNode } from "react";
import { cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vitest";
import type { AppMode } from "@/lib/factoryApiHelpers";
import { AppModeProvider } from "@/contexts/AppModeContext";
import { ApplicationLanguageProvider } from "@/contexts/ApplicationLanguageContext";
import { CompanyContext, type Company } from "@/contexts/CompanyContext";
import { useSettingsState } from "@/pages/settings/useSettingsState";

const pages = ["sessions-hub", "scheduled-whatsapp-messages", "recurring-journals", "pos-setup"];

/** The Settings state for a signed-in Admin whose active company role is `role`, opened at `section`. */
function settingsFor(role: string, mode: AppMode, section?: string) {
  window.history.replaceState({}, "", section ? `/settings?section=${section}` : "/settings");
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity, queryFn: async () => null } },
  });
  client.setQueryData(["/api/auth/me"], { id: "u-1", role: "Admin", currentRole: role });
  client.setQueryData(["/api/companies"], []);
  const selectedCompany: Company = {
    id: 7,
    name: "Test company",
    code: "TEST",
    role,
    active: true,
    companyType: "erp",
  };
  function Providers({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <ApplicationLanguageProvider>
          <AppModeProvider mode={mode}>
            <CompanyContext.Provider
              value={{
                selectedCompany,
                companies: [selectedCompany],
                isLoading: false,
                isCheckingCompanySession: false,
                isSyncingCompany: false,
                error: null,
                selectCompany: async () => true,
              }}
            >
              {children}
            </CompanyContext.Provider>
          </AppModeProvider>
        </ApplicationLanguageProvider>
      </QueryClientProvider>
    );
  }
  return renderHook(() => useSettingsState(), { wrapper: Providers }).result.current;
}

function menuKeys(state: ReturnType<typeof useSettingsState>): string[] {
  return state.visibleSidebarGroups.flatMap((group) => group.items.map((item) => item.key));
}

/** Whether a shared `?section=` link opens `page` for this role. */
function linkOpens(role: string, mode: AppMode, page: string): boolean {
  const opened = settingsFor(role, mode, page).activeSection;
  cleanup();
  return opened === page;
}

afterEach(() => {
  cleanup();
  window.history.replaceState({}, "", "/");
});

describe("Settings menu and section links", () => {
  it.each(["Admin", "Developer", "Owner", "Employee"])("uses the active %s role", (role) => {
    const menu = menuKeys(settingsFor(role, "erp"));
    cleanup();
    const allowed = ["Admin", "Developer"].includes(role);
    for (const page of pages) {
      expect(menu.includes(page), page).toBe(allowed);
      expect(linkOpens(role, "erp", page), page).toBe(allowed);
    }
    expect(menu.includes("data-tools")).toBe(role === "Developer");
    expect(linkOpens(role, "erp", "data-tools")).toBe(role === "Developer");
  });

  it("keeps POS Setup out of Factory mode", () => {
    expect(menuKeys(settingsFor("Admin", "factory"))).not.toContain("pos-setup");
    cleanup();
    expect(linkOpens("Admin", "factory", "pos-setup")).toBe(false);
    expect(linkOpens("Admin", "erp", "pos-setup")).toBe(true);
  });
});
