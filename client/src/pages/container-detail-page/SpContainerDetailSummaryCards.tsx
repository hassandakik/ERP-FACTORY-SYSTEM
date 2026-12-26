import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
// Extracted from ./SpContainerDetailView.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { SpContainerDetail } from "@/pages/containers/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containerDetailPageCatalog } from "@/i18n/catalog/container-detail-page";

export function SpContainerDetailSummaryCards({
  spc,
  baseCostAfterDiscount,
  chargesTotal,
}: {
  spc: SpContainerDetail;
  baseCostAfterDiscount: number;
  chargesTotal: number;
}) {
  const { t, tNode } = useModuleTranslation(containerDetailPageCatalog);
  const fmt2 = useDisplayUsdFormatter();
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <Card>
        <CardHeader className="pb-1">
          <CardTitle className="text-xs text-muted-foreground uppercase">
            {t("container-detail-page.supplier")}
          </CardTitle>
        </CardHeader>
        <CardContent className="font-semibold">
          {spc.supplierName || "—"}
          <p className="text-xs font-normal text-muted-foreground">{spc.invoiceNumber}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-1">
          <CardTitle className="text-xs text-muted-foreground uppercase">
            {t("container-detail-page.itemsTotal")}
          </CardTitle>
        </CardHeader>
        <CardContent className="text-xl font-semibold tabular-nums">
          {fmt2(baseCostAfterDiscount)}
          <p className="text-xs font-normal text-muted-foreground">
            {tNode("container-detail-page.items1PoS", { count: spc.lines.length })}
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-1">
          <CardTitle className="text-xs text-muted-foreground uppercase">
            {t("container-detail-page.grandTotalLabel")}
          </CardTitle>
        </CardHeader>
        <CardContent className="text-xl font-semibold tabular-nums">
          {fmt2(spc.invoiceTotalUsd)}
          {chargesTotal !== 0 && (
            <p className="text-xs font-normal text-muted-foreground">
              {tNode("container-detail-page.includingInvoice", { fmt2: fmt2(chargesTotal) })}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
