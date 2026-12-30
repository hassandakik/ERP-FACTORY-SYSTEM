import { useQuery } from "@tanstack/react-query";
import type { Company } from "@shared/schema";
import { API } from "@/lib/api/endpoints";
import { GlobalSystemOfflineCard } from "../GlobalSystemOfflineCard";
import { SystemToolsTab } from "../SystemToolsTab";
import { useSettingsAccess } from "../useSettingsAccess";

export default function SystemToolsSection() {
  const { appMode, effectiveRole, selectedCompany, isDeveloperMode } = useSettingsAccess();
  const { data: companies = [] } = useQuery<Company[]>({ queryKey: [API.companies.list.path] });
  return (
    <div className="space-y-4">
      {isDeveloperMode && <GlobalSystemOfflineCard />}
      <SystemToolsTab
        appMode={appMode}
        currentUser={{ role: effectiveRole }}
        selectedCompany={selectedCompany}
        companies={companies}
      />
    </div>
  );
}
