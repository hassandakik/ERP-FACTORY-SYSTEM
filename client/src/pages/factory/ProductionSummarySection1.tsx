// Extracted from ./ProductionSummary.tsx
import { Package, Scale, Boxes, TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatNumber } from "@/lib/formatNumber";

export function ProductionSummarySection1({
  totalBalesCount,
  totalWeightProduced,
  activeBatchCount,
  rawStockAvailable,
}: {
  totalBalesCount: number;
  totalWeightProduced: number;
  activeBatchCount: number;
  rawStockAvailable: number;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">Total Bales Produced</CardTitle>
          <Package className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <p className="text-2xl font-bold font-mono" data-testid="text-total-bales">
            {formatNumber(totalBalesCount)}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">Total Weight Produced</CardTitle>
          <Scale className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <p className="text-2xl font-bold font-mono" data-testid="text-total-weight">
            {formatNumber(totalWeightProduced)} kg
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">Active Batches</CardTitle>
          <Boxes className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <p className="text-2xl font-bold font-mono" data-testid="text-active-batches">
            {activeBatchCount}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">Raw Stock Available</CardTitle>
          <TrendingUp className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <p className="text-2xl font-bold font-mono" data-testid="text-raw-stock-available">
            {formatNumber(rawStockAvailable)} kg
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
