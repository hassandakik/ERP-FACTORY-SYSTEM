import { PageHeader } from "@/components/PageHeader";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { MhdViewManager } from "./factorysettings/MhdViewManager";

/** Admin-accessible MHD manager; other Intelligence tools remain developer-only. */
export default function FactoryMhdViewManagerPage() {
  const { t } = useApplicationLanguage();
  return (
    <main className="w-full min-w-0 max-w-full p-3 sm:p-6" data-testid="factory-mhd-view-manager-page">
      <PageHeader title={t("mhd.managerTitle")} subtitle={t("mhd.managerDescription")} />
      <MhdViewManager />
    </main>
  );
}
