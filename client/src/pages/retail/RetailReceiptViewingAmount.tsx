import type { UsdReportProjection } from "@/lib/usdReportProjection";
import { receiptPayableView, type ReceiptAmounts } from "./retailReceiptViewingAmounts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

export function RetailReceiptViewingAmount({
  receipt,
  projection,
}: {
  receipt: ReceiptAmounts;
  projection: UsdReportProjection;
}) {
  const { tNode } = useModuleTranslation(retailCatalog);

  const view = receiptPayableView(receipt, projection);
  return (
    <div>
      <div>{view.viewing}</div>
      {view.original && (
        <div className="text-xs text-muted-foreground">
          {tNode("retail.receiptAmount.original", { original: view.original })}
        </div>
      )}
    </div>
  );
}
