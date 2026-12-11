import type { UsdReportProjection } from "@/lib/usdReportProjection";
import { receiptPayableView, type ReceiptAmounts } from "./retailReceiptViewingAmounts";

export function RetailReceiptViewingAmount({
  receipt,
  projection,
}: {
  receipt: ReceiptAmounts;
  projection: UsdReportProjection;
}) {
  const view = receiptPayableView(receipt, projection);
  return (
    <div>
      <div>{view.viewing}</div>
      {view.original && <div className="text-xs text-muted-foreground">Original: {view.original}</div>}
    </div>
  );
}
