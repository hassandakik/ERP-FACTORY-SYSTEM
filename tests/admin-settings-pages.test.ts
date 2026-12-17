import { describe, expect, it, vi } from "vitest";
import { useSettingsState } from "../client/src/pages/settings/useSettingsState";

const state = vi.hoisted(() => ({ role: "", mode: "erp", allowed: [] as string[] }));
vi.mock("@/contexts/AppModeContext", () => ({ useAppMode: () => state.mode }));
vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => ({ selectedCompany: { role: state.role } }) }));
vi.mock("@/contexts/ApplicationLanguageContext", () => ({ useApplicationLanguage: () => ({ language: "en" }) }));
vi.mock("wouter", () => ({ useLocation: () => ["/settings", vi.fn()] }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: { role: "Admin", currentRole: state.role } }),
}));
vi.mock("@/hooks/use-hub-query-state", () => ({
  useHubQueryState: ({ allowedValues }: { allowedValues: string[] }) => {
    state.allowed = allowedValues;
    return ["users-permissions", vi.fn()];
  },
}));

const pages = ["sessions-hub", "scheduled-whatsapp-messages", "recurring-journals", "pos-setup"];

describe("Settings menu and section links", () => {
  it.each(["Admin", "Developer", "Owner", "Employee"])("uses the active %s role", (role) => {
    state.role = role;
    state.mode = "erp";
    const { visibleSidebarGroups } = useSettingsState();
    const menu = visibleSidebarGroups.flatMap((group) => group.items.map((item) => item.key));
    for (const keys of [menu, state.allowed]) {
      for (const page of pages) expect(keys.includes(page)).toBe(["Admin", "Developer"].includes(role));
      expect(keys.includes("data-tools")).toBe(role === "Developer");
    }
  });

  it("keeps POS Setup out of Factory mode", () => {
    state.role = "Admin";
    state.mode = "factory";
    const { visibleSidebarGroups } = useSettingsState();
    expect(visibleSidebarGroups.some((group) => group.items.some((item) => item.key === "pos-setup"))).toBe(false);
    expect(state.allowed).not.toContain("pos-setup");
  });
});
