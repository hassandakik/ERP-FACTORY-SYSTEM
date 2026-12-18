import { Button } from "@/components/ui/button";
import { CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RefreshCw } from "lucide-react";

import { useErpPOImportState } from "./useErpPOImportState";

export function POPreviewHeader({
  preview,
  draftReview,
}: {
  preview: NonNullable<ReturnType<typeof useErpPOImportState>["preview"]>;
  draftReview: ReturnType<typeof useErpPOImportState>["draftReview"];
}) {
  const { refreshStockItems, refreshStockItemsMutation } = draftReview;
  return (
    <CardHeader>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>Preview & Validation</CardTitle>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={refreshStockItems}
          disabled={refreshStockItemsMutation.isPending}
          data-testid="button-refresh-po-stock-items"
        >
          <RefreshCw className="w-4 h-4 me-2" />
          {refreshStockItemsMutation.isPending ? "Refreshing..." : "Refresh stock items"}
        </Button>
      </div>
      <CardDescription>
        Review the data and validate before importing. {preview.preview.length} container(s) found
      </CardDescription>
    </CardHeader>
  );
}
