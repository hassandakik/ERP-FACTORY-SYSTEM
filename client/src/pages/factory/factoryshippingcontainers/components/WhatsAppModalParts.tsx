// Parts of the WhatsApp package window (./WhatsAppModal.tsx).
import { Button } from "@/components/ui/button";
import { Copy, ExternalLink } from "lucide-react";
import { ExportButton } from "@/components/export/ReportExportMenu";
import type { WhatsAppPreview } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

export function ShipmentSummary({
  invoice,
  contact,
}: {
  invoice: WhatsAppPreview["row"];
  contact: WhatsAppPreview["whatsappContact"] | undefined;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="grid grid-cols-2 gap-3 text-sm rounded-md border bg-muted/30 p-3">
      <div>
        <span className="text-xs text-muted-foreground">{t("factory-loading.client")}</span>
        <p className="font-medium">{invoice.clientName || "—"}</p>
      </div>
      <div>
        <span className="text-xs text-muted-foreground">{t("factory-loading.invoice3")}</span>
        <p className="font-mono font-medium">{invoice.invoiceNumber || "—"}</p>
      </div>
      <div>
        <span className="text-xs text-muted-foreground">{t("factory-loading.container2")}</span>
        <p className="font-mono">{invoice.containerNumber || "—"}</p>
      </div>
      <div>
        <span className="text-xs text-muted-foreground">{t("factory-loading.destination")}</span>
        <p>{invoice.destination || "—"}</p>
      </div>
      <div>
        <span className="text-xs text-muted-foreground">{t("factory-loading.shippingCompany")}</span>
        <p>{invoice.shippingCompany || "—"}</p>
      </div>
      <div>
        <span className="text-xs text-muted-foreground">{t("factory-loading.whatsappContact")}</span>
        <p>{contact || <span className="text-muted-foreground italic text-xs">{t("factory-loading.notSet")}</span>}</p>
      </div>
    </div>
  );
}

export function PackageButtons({
  isZipDownloading,
  onDownloadZip,
  onCopyMessage,
  onOpenWhatsApp,
}: {
  isZipDownloading: boolean;
  onDownloadZip: () => void;
  onCopyMessage: () => void;
  onOpenWhatsApp: () => void;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <>
      <ExportButton
        variant="default"
        label={isZipDownloading ? t("factory-loading.buildingZip") : t("factory-loading.downloadZipPackage")}
        onClick={onDownloadZip}
        disabled={isZipDownloading}
        data-testid="button-download-zip"
      />
      <Button type="button" variant="outline" onClick={onCopyMessage} data-testid="button-copy-message">
        <Copy className="h-3.5 w-3.5 me-1" /> {t("factory-loading.copyMessage")}
      </Button>
      <Button type="button" variant="outline" onClick={onOpenWhatsApp} data-testid="button-open-whatsapp">
        <ExternalLink className="h-3.5 w-3.5 me-1" /> {t("factory-loading.openWhatsapp")}
      </Button>
    </>
  );
}

export function HowToSendSection() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="rounded-md border border-brand-soft-border bg-brand-soft p-3 text-xs text-brand-soft-foreground">
      <p className="font-semibold mb-1">{t("factory-loading.howToSend")}</p>
      <ol className="list-decimal list-inside space-y-0.5">
        <li>{t("factory-loading.downloadTheZipPackage")}</li>
        <li>{t("factory-loading.clickOpenWhatsappThe")}</li>
        <li>{t("factory-loading.attachTheDownloadedFiles2")}</li>
        <li>{t("factory-loading.reviewTheMessageThen")}</li>
        <li>{t("factory-loading.comeBackHereAnd")}</li>
      </ol>
    </div>
  );
}
