/**
 * BatchInfoCard — extracted presentational sub-component.
 *
 * Extracted from FactoryDispatchBatchDetail.tsx during the god-file split.
 */
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { BatchDetail } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

type BatchInfoCardProps = Pick<BatchDetail, "batch" | "customerName" | "proforma" | "finalInvoice">;

export function BatchInfoCard({ batch, customerName, proforma, finalInvoice }: BatchInfoCardProps) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">{t("factory-loading.batchInfo")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <div className="flex justify-between">
          <span className="text-muted-foreground">{t("factory-loading.customer")}</span>
          <span className="font-medium">{customerName || "—"}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">{t("factory-loading.proforma")}</span>
          <span>{proforma?.name || t("factory-loading.none")}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">{t("factory-loading.currency")}</span>
          <span>{batch.currency}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">{t("factory-loading.priceMode")}</span>
          <span>{batch.priceMode === "PER_KG" ? t("factory-loading.perKg") : t("factory-loading.perBale")}</span>
        </div>
        {batch.destination && (
          <div className="flex justify-between">
            <span className="text-muted-foreground">{t("factory-loading.destination")}</span>
            <span>{batch.destination}</span>
          </div>
        )}
        {batch.notes && (
          <div>
            <span className="text-muted-foreground text-xs">{t("factory-loading.notes")}</span>
            <p className="text-sm mt-0.5">{batch.notes}</p>
          </div>
        )}
        {finalInvoice && (
          <div className="flex justify-between pt-1 border-t">
            <span className="text-muted-foreground">{t("factory-loading.invoice3")}</span>
            <span className="font-mono font-medium text-success-soft-foreground">{finalInvoice.invoiceNumber}</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
