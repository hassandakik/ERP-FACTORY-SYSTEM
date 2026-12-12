import { useToast } from "@/hooks/use-toast";
import { openPosReceiptPdf } from "./openPosReceiptPdf";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

/** Opens the server-rendered receipt PDF, and says so when the browser blocked the pop-up. */
export function usePrintPosReceipt(): (voucherId: number) => void {
  const { t } = useModuleTranslation(posCatalog);

  const { toast } = useToast();
  return (voucherId) => {
    if (openPosReceiptPdf(voucherId)) return;
    toast({
      title: t("pos.usePrintPosReceipt.popUpBlocked"),
      description: t("pos.usePrintPosReceipt.allowPopUpsToOpenThe"),
      variant: "destructive",
    });
  };
}
