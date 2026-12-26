import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Upload, Download } from "lucide-react";
import { FileStorageTab } from "./FileStorageTab";
import { ExportAccountsSection } from "./ExportAccountsSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsExportsCatalog } from "@/i18n/catalog/settings-exports";

const FILE_TABS = ["files", "export-accounts"] as const;
type FileTab = (typeof FILE_TABS)[number];

export function FileStorageAndExport() {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  const [tab, setTab] = useHubQueryState<FileTab>({ key: "tab", allowedValues: FILE_TABS, defaultValue: "files" });
  return (
    <div className="space-y-4">
      <Tabs value={tab} onValueChange={(value) => setTab(value as FileTab)}>
        <TabsList aria-label={t("settings-exports.filesAndExports")}>
          <TabsTrigger value="files" data-testid="tab-file-storage">
            <Upload className="h-3.5 w-3.5" />
            {t("settings-exports.fileStorage")}
          </TabsTrigger>
          <TabsTrigger value="export-accounts" data-testid="tab-export-accounts">
            <Download className="h-3.5 w-3.5" />
            {t("settings-exports.exportAccounts")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="files" className="mt-4">
          <FileStorageTab />
        </TabsContent>

        <TabsContent value="export-accounts" className="mt-4">
          <ExportAccountsSection />
        </TabsContent>
      </Tabs>
    </div>
  );
}
