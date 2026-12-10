import { useState } from "react";
import { History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RetailSupplierImportHistory } from "./RetailSupplierImportHistory";
import { RetailLabelPrintDialog } from "./retailLabels";
import type { RetailSupplierReceiptLabelItem } from "./retailSupplierReceiptLabels";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

export function RetailSackHistoryButton({ companyId }: { companyId: number }) {
  const { t } = useModuleTranslation(retailCatalog);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [items, setItems] = useState<RetailSupplierReceiptLabelItem[]>([]);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-11 gap-2"
        disabled={!companyId}
        onClick={() => setHistoryOpen(true)}
      >
        <History className="h-4 w-4" /> {t("retail.retailSackHistoryButton.sacksReceiptHistory")}
      </Button>
      <RetailSupplierImportHistory
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        companyId={companyId}
        onReprint={(labels) => {
          setItems(labels);
          setHistoryOpen(false);
          setLabelsOpen(true);
        }}
      />
      <RetailLabelPrintDialog
        open={labelsOpen}
        onOpenChange={(open) => {
          setLabelsOpen(open);
          if (!open) setHistoryOpen(true);
        }}
        items={items}
        purpose="supplier-receipt"
      />
    </>
  );
}
