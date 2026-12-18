import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router } from "wouter";
import { API } from "@/lib/api/endpoints";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSettingsState } from "../client/src/pages/settings/useSettingsState";

const state = vi.hoisted(() => ({ role: "", mode: "erp", allowed: [] as string[] }));

beforeEach(async () => {
  const AppModeContext = await import("@/contexts/AppModeContext");
  vi.spyOn(AppModeContext, "useAppMode").mockImplementation(vi.fn().mockImplementation(() => state.mode));
  const CompanyContext = await import("@/contexts/CompanyContext");
  vi.spyOn(CompanyContext, "useCompany").mockImplementation(
    vi.fn().mockImplementation(() => ({ selectedCompany: { role: state.role } }))
  );
  const ApplicationLanguageContext = await import("@/contexts/ApplicationLanguageContext");
  vi.spyOn(ApplicationLanguageContext, "useApplicationLanguage").mockImplementation(
    vi.fn().mockImplementation(() => ({ language: "en" }))
  );
  const use_hub_query_state = await import("@/hooks/use-hub-query-state");
  vi.spyOn(use_hub_query_state, "useHubQueryState").mockImplementation(
    vi.fn().mockImplementation(({ allowedValues }: { allowedValues: string[] }) => {
      state.allowed = allowedValues;
      return ["users-permissions", vi.fn()];
    })
  );
});

function renderSettings() {
  const client = new QueryClient();
  client.setQueryData([API.auth.me.path], { role: "Admin", currentRole: state.role });
  let groups: ReturnType<typeof useSettingsState>["visibleSidebarGroups"] = [];
  function Settings() {
    groups = useSettingsState().visibleSidebarGroups;
    return null;
  }
  renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client },
      createElement(Router, { ssrPath: "/settings", children: createElement(Settings) })
    )
  );
  client.clear();
  return groups;
}

const pages = ["sessions-hub", "scheduled-whatsapp-messages", "recurring-journals", "pos-setup"];

describe("Settings menu and section links", () => {
  it.each(["Admin", "Developer", "Owner", "Employee"])("uses the active %s role", (role) => {
    state.role = role;
    state.mode = "erp";
    const visibleSidebarGroups = renderSettings();
    const menu = visibleSidebarGroups.flatMap((group) => group.items.map((item) => item.key));
    for (const keys of [menu, state.allowed]) {
      for (const page of pages) expect(keys.includes(page)).toBe(["Admin", "Developer"].includes(role));
      expect(keys.includes("data-tools")).toBe(role === "Developer");
    }
  });

  it("keeps POS Setup out of Factory mode", () => {
    state.role = "Admin";
    state.mode = "factory";
    const visibleSidebarGroups = renderSettings();
    expect(visibleSidebarGroups.some((group) => group.items.some((item) => item.key === "pos-setup"))).toBe(false);
    expect(state.allowed).not.toContain("pos-setup");
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
