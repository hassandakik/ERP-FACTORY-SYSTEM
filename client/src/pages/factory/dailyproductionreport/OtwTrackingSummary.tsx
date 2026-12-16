// Extracted from ./FactoryOtwTrackingTab.tsx
import { useOtwViewingAmount } from "./useOtwViewingAmount";
import { Package, Ship, Truck, DollarSign, Clock, Scale } from "lucide-react";
import { SummaryCard } from "../factoryotwtrackingtab/components/SummaryCard";
import { useFactoryOtwTrackingTabModel } from "./FactoryOtwTrackingTabModel";

export function OtwTrackingSummary({ m }: { m: ReturnType<typeof useFactoryOtwTrackingTabModel> }) {
  const displayAmount = useOtwViewingAmount();
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">
      <SummaryCard
        label="Active containers"
        value={m.otwContainers.length}
        icon={<Package className="h-5 w-5 text-blue-500" />}
        accent="bg-blue-500/10"
        helper="Currently tracked"
      />
      <SummaryCard
        label="In transit"
        value={m.inTransit}
        icon={<Truck className="h-5 w-5 text-cyan-500" />}
        accent="bg-cyan-500/10"
        helper={m.arrived + " arrived"}
      />
      <SummaryCard
        label="Delayed"
        value={m.delayed}
        icon={<Clock className="h-5 w-5 text-destructive-soft-foreground" />}
        accent="bg-destructive-soft"
        helper="Past ETA date"
      />
      <SummaryCard
        label="Total weight"
        value={Math.round(m.totalWeight).toLocaleString() + " KG"}
        icon={<Scale className="h-5 w-5 text-violet-500" />}
        accent="bg-violet-500/10"
        helper="Filtered containers"
      />
      {Object.entries(m.totalByCurrencyWithUsdBalance).map(([ccy, item]) => (
        <SummaryCard
          key={"total-" + ccy}
          label={ccy === "USD" ? "Total (USD basis)" : "Total (" + ccy + ")"}
          value={displayAmount(ccy, item.symbol, item.amount)}
          icon={<DollarSign className="h-5 w-5 text-success-soft-foreground" />}
          accent="bg-success-soft"
          helper={ccy === "USD" ? "Cost + freight + commission" : "Container cost"}
        />
      ))}
      {Object.entries(m.freightByCurrency).map(([ccy, item]) => (
        <SummaryCard
          key={"freight-" + ccy}
          label={ccy === "USD" ? "Freight (USD basis)" : "Freight (" + ccy + ")"}
          value={displayAmount(ccy, item.symbol, item.amount)}
          icon={<Ship className="h-5 w-5 text-sky-500" />}
          accent="bg-sky-500/10"
          helper="Filtered containers"
        />
      ))}
    </div>
  );
}
