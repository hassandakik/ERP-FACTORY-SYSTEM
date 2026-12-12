import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
// Extracted from ./SpContainerDetailView.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { SpContainerDetail } from "@/pages/containers/types";

export function SpContainerDetailSummaryCards({
  spc,
  baseCostAfterDiscount,
  chargesTotal,
}: {
  spc: SpContainerDetail;
  baseCostAfterDiscount: number;
  chargesTotal: number;
}) {
  const fmt2 = useDisplayUsdFormatter();
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <Card>
        <CardHeader className="pb-1">
          <CardTitle className="text-xs text-muted-foreground uppercase">Supplier</CardTitle>
        </CardHeader>
        <CardContent className="font-semibold">
          {spc.supplierName || "—"}
          <p className="text-xs font-normal text-muted-foreground">{spc.invoiceNumber}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-1">
          <CardTitle className="text-xs text-muted-foreground uppercase">Items Total</CardTitle>
        </CardHeader>
        <CardContent className="text-xl font-semibold tabular-nums">
          {fmt2(baseCostAfterDiscount)}
          <p className="text-xs font-normal text-muted-foreground">{spc.lines.length} items in 1 PO(s)</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-1">
          <CardTitle className="text-xs text-muted-foreground uppercase">Grand Total</CardTitle>
        </CardHeader>
        <CardContent className="text-xl font-semibold tabular-nums">
          {fmt2(spc.invoiceTotalUsd)}
          {chargesTotal !== 0 && (
            <p className="text-xs font-normal text-muted-foreground">Including {fmt2(chargesTotal)} invoice charges</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
