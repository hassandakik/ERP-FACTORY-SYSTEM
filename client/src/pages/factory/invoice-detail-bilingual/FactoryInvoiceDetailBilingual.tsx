import { useRoute } from "wouter";
import { Languages } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import FactoryInvoiceDetail from "./FactoryInvoiceDetail";
import { ReportExportMenu } from "@/components/export/ReportExportMenu";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export default function FactoryInvoiceDetailBilingual() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const [, params] = useRoute("/factory/sales/invoices/:id");
  const orderId = params?.id;
  const { toast } = useToast();

  const download = async (path: string, fileName: string) => {
    if (!orderId) return;
    try {
      await downloadFromUrl(`/api/factory/customer-orders/${orderId}/${path}`, { fileName });
    } catch (error) {
      toast({
        title: t("factory-sales.exportFailed"),
        description: error instanceof Error ? error.message : t("factory-sales.pleaseTryAgain"),
        variant: "destructive",
      });
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center justify-end gap-2 border-b bg-background px-6 py-2">
        <Languages className="h-4 w-4 text-muted-foreground" />
        <span className="me-auto text-sm text-muted-foreground">{t("factory-sales.exportThisInvoiceUsing")}</span>
        <ReportExportMenu
          size="sm"
          data-testid="button-bilingual-document-actions"
          options={[
            {
              id: "excel-en",
              kind: "excel",
              label: t("factory-sales.exportExcelEnglish"),
              onSelect: () => download("export-excel?lang=en", exportFileName(`invoice ${orderId} en`, "xlsx")),
            },
            {
              id: "excel-ar",
              kind: "excel",
              label: t("factory-sales.exportExcel2"),
              onSelect: () => download("export-excel?lang=ar", exportFileName(`invoice ${orderId} ar`, "xlsx")),
            },
            {
              id: "loading-en",
              kind: "excel",
              label: t("factory-sales.exportExcelEnglishLoading"),
              onSelect: () => download("pending-export?lang=en", exportFileName(`loading list ${orderId} en`, "xlsx")),
            },
            {
              id: "loading-ar",
              kind: "excel",
              label: t("factory-sales.exportExcel3"),
              onSelect: () => download("pending-export?lang=ar", exportFileName(`loading list ${orderId} ar`, "xlsx")),
            },
            {
              id: "pdf-en",
              kind: "pdf",
              label: t("factory-sales.exportPdfEnglish"),
              onSelect: () => download("export-pdf?lang=en", exportFileName(`invoice ${orderId} en`, "pdf")),
            },
            {
              id: "pdf-ar",
              kind: "pdf",
              label: t("factory-sales.exportPdf2"),
              onSelect: () => download("export-pdf?lang=ar", exportFileName(`invoice ${orderId} ar`, "pdf")),
            },
            {
              id: "pdf-en-no-charges",
              kind: "pdf",
              label: t("factory-sales.exportPdfEnglishNo"),
              onSelect: () =>
                download("export-pdf?lang=en&noCharges=1", exportFileName(`invoice ${orderId} en no charges`, "pdf")),
            },
            {
              id: "pdf-ar-no-charges",
              kind: "pdf",
              label: t("factory-sales.exportPdf3"),
              onSelect: () =>
                download("export-pdf?lang=ar&noCharges=1", exportFileName(`invoice ${orderId} ar no charges`, "pdf")),
            },
          ]}
        />
      </div>
      <div className="min-h-0 flex-1">
        <FactoryInvoiceDetail />
      </div>
    </div>
  );
}
