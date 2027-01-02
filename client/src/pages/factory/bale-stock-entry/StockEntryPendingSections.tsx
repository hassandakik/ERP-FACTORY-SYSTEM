import { ScanLine } from "lucide-react";
import { TabsContent, TabsTrigger } from "@/components/ui/tabs";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
import { PendingBalesTab } from "./PendingBalesTab";
import { StockEntryTab } from "./StockEntryTab";

export function StockEntryPendingTrigger({ showEntry }: { showEntry: boolean }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    showEntry && (
      <>
        <TabsTrigger value="entry" data-testid="tab-stock-entry">
          <ScanLine className="me-1 h-4 w-4" />
          {t("factory-production.stockEntry")}
        </TabsTrigger>
        <TabsTrigger value="pending">{t("factory-production.pendingBales")}</TabsTrigger>
      </>
    )
  );
}

export function StockEntryPendingContent({
  showEntry,
  showHistory,
  onOpenHistory,
}: {
  showEntry: boolean;
  showHistory: boolean;
  onOpenHistory: () => void;
}) {
  return (
    showEntry && (
      <>
        <TabsContent value="entry" className="mt-4 min-w-0">
          <StockEntryTab showHistory={showHistory} onOpenHistory={onOpenHistory} />
        </TabsContent>
        <TabsContent value="pending">
          <PendingBalesTab />
        </TabsContent>
      </>
    )
  );
}
