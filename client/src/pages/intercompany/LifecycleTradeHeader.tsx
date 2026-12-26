// Extracted from ./IntercompanyLifecycle.tsx
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { formatUsd } from "@/lib/moneyDisplay";
import { CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useIntercompanyLifecycleContentState } from "./useIntercompanyLifecycleContentState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { intercompanyCatalog } from "@/i18n/catalog/intercompany";

export function LifecycleTradeHeader({
  trade,
}: {
  trade: NonNullable<ReturnType<typeof useIntercompanyLifecycleContentState>["trade"]>;
}) {
  const { tNode } = useModuleTranslation(intercompanyCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  return (
    <CardHeader>
      <CardTitle>{tNode("intercompany.verifiedCompanyPair", { containerNumber: trade.containerNumber })}</CardTitle>
      <CardDescription>
        {tNode("intercompany.propertiesErpConfirmedLanded", {
          sourceCompanyId: trade.sourceCompanyId,
          destinationCompanyId: trade.destinationCompanyId,
          landedCost: formatDisplayUsd(trade.landedCost),
          landedCost2: formatUsd(trade.landedCost),
          version: trade.version,
        })}
      </CardDescription>
    </CardHeader>
  );
}
