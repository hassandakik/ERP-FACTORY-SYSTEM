import { formatUsdOrZero } from "@/lib/moneyDisplay";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { type TransporterDetail } from "./FactoryTransportersPaymentDialog";

export function TransporterStatementSummary({ data }: { data: TransporterDetail }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-xs text-muted-foreground font-normal">TOTAL CHARGED</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="break-words text-xl font-semibold tabular-nums sm:text-2xl">
            {formatUsdOrZero(data.totalCharged)}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-xs text-muted-foreground font-normal">TOTAL PAID</CardTitle>
        </CardHeader>
        <CardContent>
          <div
            className={`break-words text-xl font-semibold tabular-nums sm:text-2xl ${data.totalPaid > 0 ? "text-success-soft-foreground" : ""}`}
          >
            {formatUsdOrZero(data.totalPaid)}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-xs text-muted-foreground font-normal">OUTSTANDING</CardTitle>
        </CardHeader>
        <CardContent>
          <div
            className={`break-words text-xl font-semibold tabular-nums sm:text-2xl ${data.outstanding > 0 ? "text-destructive-soft-foreground" : data.outstanding < 0 ? "text-success-soft-foreground" : ""}`}
          >
            {formatUsdOrZero(data.outstanding)}
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">positive = you owe them</p>
        </CardContent>
      </Card>
    </div>
  );
}
