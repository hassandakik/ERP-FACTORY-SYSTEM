// Extracted from ./BalesHistory.tsx to keep that module under the source-size cap.
import { useFactoryMhdView } from "@/hooks/use-factory-mhd-view";
import { useBalesHistoryModel } from "./useBalesHistoryModel";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl } from "@/lib/exportFile";
import type { RouteComponentProps } from "wouter";
/** Routed standalone (receives route props) or embedded as a hub tab panel. */
export type EmbeddablePageProps = { embedded?: boolean } & Partial<RouteComponentProps>;

export function useBalesHistoryState({ embedded = false }: EmbeddablePageProps) {
  const mhd = useFactoryMhdView();
  const model = useBalesHistoryModel();
  const { toast } = useToast();
  const downloadExport = async (url: string, fileName: string) => {
    try {
      await downloadFromUrl(url, { fileName });
    } catch (error) {
      toast({
        title: "Export failed",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    }
  };
  return { ...model, downloadExport, embedded, mhd, model };
}
