/** Settings holds navigation only: each section arrives on demand and stays closed without its access. */
import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../helpers";
import { SettingsSectionPanel } from "@/pages/settings/SettingsSectionPanel";
import { allowedSettingsItems, settingsGroups } from "@/pages/settings/settingsNavigation";
import { settingsSectionImports } from "@/pages/settings/settingsSectionImports";
import { CompanyContext, type Company } from "@/contexts/CompanyContext";
import type { SettingsAccess } from "@/pages/settings/useSettingsAccess";

const access = (overrides: Partial<SettingsAccess> = {}): SettingsAccess => ({
  selectedCompany: null,
  appMode: "erp",
  effectiveRole: "User",
  userLoaded: true,
  showSupplierTrackingDefaults: true,
  canManageCompanyTimezone: false,
  isDeveloperMode: false,
  canAccessSystemTools: false,
  canAccessAdminSections: false,
  ...overrides,
});

const everything = access({
  canManageCompanyTimezone: true,
  isDeveloperMode: true,
  canAccessSystemTools: true,
  canAccessAdminSections: true,
});

const openSection = (section: string, given: SettingsAccess) =>
  renderWithProviders(
    <CompanyContext.Provider
      value={{
        selectedCompany: given.selectedCompany,
        companies: given.selectedCompany ? [given.selectedCompany] : [],
        isLoading: false,
        isCheckingCompanySession: false,
        error: null,
        selectCompany: async () => true,
      }}
    >
      <div data-testid="panel">
        <SettingsSectionPanel section={section} access={given} />
      </div>
    </CompanyContext.Provider>
  );

const factoryCompany: Company = {
  id: 2,
  code: "BEIRUT",
  name: "Beirut Factory",
  active: true,
  companyType: "factory",
  role: "Developer",
  assignedLocationId: null,
};
const attendanceAccess = (overrides: Partial<SettingsAccess> = {}) =>
  access({
    ...everything,
    appMode: "factory",
    effectiveRole: "Developer",
    selectedCompany: factoryCompany,
    ...overrides,
  });
const visibleKeys = (given: SettingsAccess) =>
  settingsGroups(given, "Excel").flatMap((group) => allowedSettingsItems(given, group.items).map((item) => item.key));

describe("Settings sections", () => {
  it("has page code for every section the navigation can open, and no other", () => {
    const keys = (["erp", "factory"] as const).flatMap((appMode) =>
      settingsGroups({ ...everything, appMode }, "Excel").flatMap((group) =>
        group.items.filter((item) => !item.href).map((item) => item.key)
      )
    );
    expect(keys).not.toContain("floating-widgets");
    expect([...new Set(keys)].sort()).toEqual(Object.keys(settingsSectionImports).sort());
  });

  it.each([
    "appearance-seasonal",
    "data-tools",
    "excel-appearance",
    "supplier-tracking-defaults",
    "sessions-hub",
    "ai-assistant",
    "recurring-journals",
    "scheduled-whatsapp-messages",
    "system",
    "pos-setup",
    "fx-rates",
    "automatic-priority-printing",
    "attendance-devices",
    "company-timezone",
    "not-a-section",
  ])("shows nothing for %s without its access", (section) => {
    openSection(section, access());
    expect(screen.getByTestId("panel")).toBeEmptyDOMElement();
  });

  it("keeps the factory-only sections out of the ERP and POS Setup out of the factory", () => {
    for (const [section, appMode] of [
      ["company-timezone", "erp"],
      ["fx-rates", "erp"],
      ["automatic-priority-printing", "erp"],
      ["attendance-devices", "erp"],
      ["pos-setup", "factory"],
    ] as const) {
      const { unmount } = openSection(section, { ...everything, appMode });
      expect(screen.getByTestId("panel")).toBeEmptyDOMElement();
      unmount();
    }
  });

  it.each(["Admin", "Owner", "Developer"])(
    "opens the attendance device settings for a full Factory %s",
    async (role) => {
      const given = attendanceAccess({ effectiveRole: role, selectedCompany: { ...factoryCompany, role } });
      expect(visibleKeys(given)).toContain("attendance-devices");
      // Loaded first: this is about who sees the section, not how fast its code arrives.
      await settingsSectionImports["attendance-devices"]();
      openSection("attendance-devices", given);
      expect(await screen.findByTestId("factory-attendance-devices")).toBeInTheDocument();
      expect(screen.getByTestId("factory-machine-attendance")).toBeInTheDocument();
    }
  );

  it("does not expose attendance settings through the menu or direct section for restricted contexts", () => {
    const denied = [
      attendanceAccess({ appMode: "erp" }),
      attendanceAccess({ selectedCompany: null }),
      attendanceAccess({ selectedCompany: { ...factoryCompany, companyType: "erp" } }),
      attendanceAccess({ selectedCompany: { ...factoryCompany, assignedLocationId: 9 } }),
      attendanceAccess({ effectiveRole: "Manager", selectedCompany: { ...factoryCompany, role: "Manager" } }),
      attendanceAccess({ canAccessAdminSections: false }),
    ];
    for (const given of denied) {
      expect(visibleKeys(given)).not.toContain("attendance-devices");
      const { unmount } = openSection("attendance-devices", given);
      expect(screen.getByTestId("panel")).toBeEmptyDOMElement();
      unmount();
    }
  });

  it("loads an open section on demand", async () => {
    openSection("preferences", access());
    expect(screen.queryByRole("heading", { name: "Preferences", level: 2 })).not.toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "Preferences", level: 2 }, { timeout: 10_000 })
    ).toBeInTheDocument();
  });
});
