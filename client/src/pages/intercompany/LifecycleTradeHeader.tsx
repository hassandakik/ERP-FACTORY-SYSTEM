// Extracted from ./IntercompanyLifecycle.tsx
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { formatUsd } from "@/lib/moneyDisplay";
import { CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useIntercompanyLifecycleContentState } from "./useIntercompanyLifecycleContentState";

export function LifecycleTradeHeader({
  trade,
}: {
  trade: NonNullable<ReturnType<typeof useIntercompanyLifecycleContentState>["trade"]>;
}) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  return (
    <CardHeader>
      <CardTitle>{trade.containerNumber} — verified company pair</CardTitle>
      <CardDescription>
        Properties #{trade.sourceCompanyId} / ERP #{trade.destinationCompanyId}. Confirmed landed cost{" "}
        {formatDisplayUsd(trade.landedCost)} (booked {formatUsd(trade.landedCost)}). Trade version {trade.version}.
      </CardDescription>
    </CardHeader>
  );
}
