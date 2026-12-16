// Extracted from ./Settings.tsx
import { FxRatesCard } from "./FxRatesCard";
import { CompanyTimezoneCard } from "./CompanyTimezoneCard";
import { AutomaticPriorityPrintingCard } from "../factory/factorysettings/AutomaticPriorityPrintingCard";
import { useSettingsState } from "./useSettingsState";

export function FactorySettingsSections({
  activeSection,
  canAccessAdminSections,
  appMode,
  canManageCompanyTimezone,
}: Pick<
  ReturnType<typeof useSettingsState>,
  "activeSection" | "canAccessAdminSections" | "appMode" | "canManageCompanyTimezone"
>) {
  return (
    <>
      {" "}
      {activeSection === "automatic-priority-printing" && canAccessAdminSections && appMode === "factory" && (
        <div className="space-y-5 max-w-3xl">
          <AutomaticPriorityPrintingCard />
        </div>
      )}
      {activeSection === "fx-rates" && appMode === "factory" && (
        <div className="space-y-5 max-w-2xl">
          <FxRatesCard />
        </div>
      )}
      {activeSection === "company-timezone" &&
        canAccessAdminSections &&
        appMode === "factory" &&
        canManageCompanyTimezone && (
          <div className="space-y-5 max-w-2xl">
            <CompanyTimezoneCard />
          </div>
        )}
    </>
  );
}
