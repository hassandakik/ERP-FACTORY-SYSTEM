import { Button } from "@/components/ui/button";
import { CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RefreshCw } from "lucide-react";

import { useErpPOImportState } from "./useErpPOImportState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog } from "@/i18n/catalog/poimport";

export function POPreviewHeader({
  preview,
  draftReview,
}: {
  preview: NonNullable<ReturnType<typeof useErpPOImportState>["preview"]>;
  draftReview: ReturnType<typeof useErpPOImportState>["draftReview"];
}) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const { refreshStockItems, refreshStockItemsMutation } = draftReview;
  return (
    <CardHeader>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>{t("poimport.previewValidation")}</CardTitle>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={refreshStockItems}
          disabled={refreshStockItemsMutation.isPending}
          data-testid="button-refresh-po-stock-items"
        >
          <RefreshCw className="w-4 h-4 me-2" />
          {refreshStockItemsMutation.isPending ? t("poimport.refreshing") : t("poimport.refreshStockItems")}
        </Button>
      </div>
      <CardDescription>{tNode("poimport.reviewTheDataAnd", { count: preview.preview.length })}</CardDescription>
    </CardHeader>
  );
}
