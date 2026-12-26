/** Settings holds navigation only: each section arrives on demand and stays closed without its access. */
import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../helpers";
import { SettingsSectionPanel } from "@/pages/settings/SettingsSectionPanel";
import { settingsGroups } from "@/pages/settings/settingsNavigation";
import { settingsSectionImports } from "@/pages/settings/settingsSectionImports";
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
    <div data-testid="panel">
      <SettingsSectionPanel section={section} access={given} />
    </div>
  );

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
    "recurring-journals",
    "scheduled-whatsapp-messages",
    "system",
    "pos-setup",
    "fx-rates",
    "automatic-priority-printing",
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
      ["pos-setup", "factory"],
    ] as const) {
      const { unmount } = openSection(section, { ...everything, appMode });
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
