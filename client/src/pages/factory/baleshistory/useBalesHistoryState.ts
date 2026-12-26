// Extracted from ./BalesHistory.tsx to keep that module under the source-size cap.
import { useFactoryMhdView } from "@/hooks/use-factory-mhd-view";
import { useBalesHistoryModel } from "./useBalesHistoryModel";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl } from "@/lib/exportFile";
import type { RouteComponentProps } from "wouter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";
/** Routed standalone (receives route props) or embedded as a hub tab panel. */
export type EmbeddablePageProps = { embedded?: boolean } & Partial<RouteComponentProps>;

export function useBalesHistoryState({ embedded = false }: EmbeddablePageProps) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const mhd = useFactoryMhdView();
  const model = useBalesHistoryModel();
  const { toast } = useToast();
  const downloadExport = async (url: string, fileName: string) => {
    try {
      await downloadFromUrl(url, { fileName });
    } catch (error) {
      toast({
        title: t("factory-stock.exportFailed"),
        description: error instanceof Error ? error.message : t("factory-stock.pleaseTryAgain"),
        variant: "destructive",
      });
    }
  };
  return { ...model, downloadExport, embedded, mhd, model };
}
