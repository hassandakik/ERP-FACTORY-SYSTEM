import { useLocation } from "wouter";
import { Download, FileDown, FileSpreadsheet, PackageCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { downloadBlob } from "@/lib/downloadBlob";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { productNamesCatalog } from "@/i18n/catalog/product-names";

function orderIdFromPath(path: string): string | null {
  return (
    path.match(/^\/factory\/sales\/pending-invoices\/(\d+)\/verify/)?.[1] ??
    path.match(/^\/factory\/invoices\/(\d+)\/loading-scan/)?.[1] ??
    null
  );
}

export function FactoryBilingualDocumentActions() {
  const { t } = useModuleTranslation(productNamesCatalog);
  const [location] = useLocation();
  const orderId = orderIdFromPath(location);
  const { toast } = useToast();
  if (!orderId) return null;

  const download = async (path: string, fallbackName: string) => {
    try {
      const response = await fetch(`/api/factory/customer-orders/${orderId}/${path}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || t("product-names.exportFailed2", { status: response.status }));
      }
      const blob = await response.blob();
      if (!blob.size) throw new Error(t("product-names.serverReturnedAnEmpty"));
      const disposition = response.headers.get("content-disposition") || "";
      const encoded = disposition.match(/filename\*=UTF-8''([^;\s]+)/i)?.[1];
      const plain = disposition.match(/filename="([^"]+)"/i)?.[1];
      downloadBlob(blob, encoded ? decodeURIComponent(encoded) : plain || fallbackName);
    } catch (error) {
      toast({
        title: t("product-names.exportFailed"),
        description: error instanceof Error ? error.message : t("product-names.unableToExport"),
        variant: "destructive",
      });
    }
  };

  return (
    <div className="mb-3 flex justify-end">
      <DocumentLanguageMenu download={download} />
    </div>
  );
}

function DocumentLanguageMenu({ download }: { download: (path: string, fallbackName: string) => Promise<void> }) {
  const { t } = useModuleTranslation(productNamesCatalog);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="outline">
          <Download className="me-2 h-4 w-4" />
          {t("product-names.documentLanguage")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>{t("product-names.english")}</DropdownMenuLabel>
        <DropdownMenuItem onClick={voidAsync(() => download("export-pdf?lang=en", "invoice-en.pdf"))}>
          <FileDown className="h-4 w-4" /> {t("product-names.englishPdf")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={voidAsync(() => download("export-excel?lang=en", "invoice-en.xlsx"))}>
          <FileSpreadsheet className="h-4 w-4" /> {t("product-names.englishExcel")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={voidAsync(() => download("pending-export?lang=en", "loading-en.xlsx"))}>
          <PackageCheck className="h-4 w-4" /> {t("product-names.englishLoadingList")}
        </DropdownMenuItem>

        <DropdownMenuSeparator />
        <DropdownMenuLabel dir="rtl">العربية</DropdownMenuLabel>
        <DropdownMenuItem dir="rtl" onClick={voidAsync(() => download("export-pdf?lang=ar", "invoice-ar.pdf"))}>
          <FileDown className="h-4 w-4" /> {t("product-names.pdf")}
        </DropdownMenuItem>
        <DropdownMenuItem dir="rtl" onClick={voidAsync(() => download("export-excel?lang=ar", "invoice-ar.xlsx"))}>
          <FileSpreadsheet className="h-4 w-4" /> {t("product-names.excel")}
        </DropdownMenuItem>
        <DropdownMenuItem dir="rtl" onClick={voidAsync(() => download("pending-export?lang=ar", "loading-ar.xlsx"))}>
          <PackageCheck className="h-4 w-4" /> قائمة تحميل عربية
        </DropdownMenuItem>

        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t("product-names.franAis")}</DropdownMenuLabel>
        <DropdownMenuItem onClick={voidAsync(() => download("export-pdf?lang=fr", "facture-fr.pdf"))}>
          <FileDown className="h-4 w-4" /> {t("product-names.facturePdfFranAise")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={voidAsync(() => download("export-excel?lang=fr", "facture-fr.xlsx"))}>
          <FileSpreadsheet className="h-4 w-4" /> {t("product-names.factureExcelFranAise")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={voidAsync(() => download("pending-export?lang=fr", "chargement-fr.xlsx"))}>
          <PackageCheck className="h-4 w-4" /> {t("product-names.listeDeChargementFran")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
