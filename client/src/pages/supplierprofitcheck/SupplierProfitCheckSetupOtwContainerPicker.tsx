// Extracted from ./SupplierProfitCheckSetup.tsx to keep that module under the source-size cap.
import {
  AlertTriangle,
  CheckCircle,
  CircleDollarSign,
  Container,
  Hash,
  Loader2,
  ShoppingCart,
  TrendingUp,
  Truck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NumericInput } from "@/components/ui/numeric-input";
import { StatCard } from "./components/StatCard";
import { fmt } from "./utils";
import type { useSupplierProfitCheckModel } from "./useSupplierProfitCheckModel";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";

export type ProfitModel = ReturnType<typeof useSupplierProfitCheckModel>;

export function OtwContainerPicker({ model }: { model: ProfitModel }) {
  return (
    <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
      <div className="flex items-center gap-2">
        <Container className="w-3.5 h-3.5 text-blue-500" />
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">OTW Containers</span>
        {model.otwContainerIds.length > 0 && (
          <Badge className="text-[11px] px-1.5 py-0 h-4">{model.otwContainerIds.length} selected</Badge>
        )}
        {model.otwContainerIds.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="h-6 text-xs px-2 ms-auto"
            onClick={() => model.setOtwContainerIds([])}
          >
            Clear
          </Button>
        )}
      </div>
      {!model.supplierId ? (
        <p className="text-xs text-muted-foreground italic">Select a supplier first to see OTW containers.</p>
      ) : model.isLoadingOtw ? (
        <div className="flex items-center gap-2 py-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
          <span className="text-xs text-muted-foreground">Loading containers…</span>
        </div>
      ) : model.otwContainers.length === 0 ? (
        <p className="text-xs text-muted-foreground italic">No OTW containers found for this supplier.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {model.otwContainers.map((container) => {
            const selected = model.otwContainerIds.includes(container.id);
            const itemCount = Number(container.loaded_items_count) || 0;
            return (
              <label
                key={container.id}
                className={`flex items-center gap-2 rounded-md border px-3 py-2 cursor-pointer text-xs hover-elevate transition-colors ${selected ? "border-blue-500/60 bg-blue-500/10" : "bg-background"}`}
                data-testid={`container-checkbox-${container.id}`}
              >
                <Checkbox
                  checked={selected}
                  onCheckedChange={(checked) =>
                    model.setOtwContainerIds((previous) =>
                      checked ? [...previous, container.id] : previous.filter((id) => id !== container.id)
                    )
                  }
                />
                <div>
                  <div className="font-mono font-semibold">{container.container_number}</div>
                  <div className="text-muted-foreground text-[11px]">
                    {itemCount > 0 ? `${itemCount} items` : "No items loaded"}
                    {container.eta ? ` · ETA ${container.eta}` : ""}
                  </div>
                </div>
              </label>
            );
          })}
        </div>
      )}
      {model.otwContainerIds.length === 0 && model.otwContainers.length > 0 && (
        <p className="text-xs text-warning-soft-foreground">
          <AlertTriangle className="w-3 h-3 inline me-1" />
          Select at least one container to load items.
        </p>
      )}
    </div>
  );
}

export function LandingCharges({ model }: { model: ProfitModel }) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  const inputs = [
    { label: "Freight", value: model.freight, set: model.setFreight, id: "input-freight" },
    { label: "Duties", value: model.duties, set: model.setDuties, id: "input-duties" },
    { label: "Transportation", value: model.otherCharges, set: model.setOtherCharges, id: "input-other-charges" },
    { label: "Surcharge", value: model.surcharge, set: model.setSurcharge, id: "input-surcharge" },
  ];
  return (
    <div className="rounded-xl border bg-muted/40 p-4">
      <div className="flex flex-wrap items-center gap-5">
        <div className="flex items-center gap-2 shrink-0">
          <div className="p-1.5 rounded-lg bg-warning-soft">
            <Truck className="w-3.5 h-3.5 text-warning-soft-foreground" />
          </div>
          <span className="text-xs font-bold text-muted-foreground uppercase tracking-widest">Landing Charges</span>
        </div>
        <div className="flex flex-wrap gap-3 flex-1">
          {inputs.map((input) => (
            <div key={input.id} className="space-y-1 w-32">
              <label className="text-[11px] text-muted-foreground font-medium">{input.label}</label>
              <div className="relative">
                <span className="absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground text-xs font-medium">
                  $
                </span>
                <NumericInput
                  min="0"
                  placeholder="0"
                  value={input.value}
                  onChange={(event) => input.set(event.target.value)}
                  className="h-8 ps-6 text-end font-mono"
                  data-testid={input.id}
                />
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[
            {
              label: "Total Extra",
              value: formatDisplayUsd(model.totalExtraCharges, 2),
              highlight: false,
            },
            { label: "Total Bales", value: model.totalBales.toLocaleString(), highlight: false },
            {
              label: "Extra / Bale",
              value: formatDisplayUsd(model.extraCostPerBale, 2),
              highlight: true,
            },
          ].map((metric) => (
            <div
              key={metric.label}
              className={`rounded-lg px-3 py-1.5 text-center ${metric.highlight ? "bg-warning-soft border border-warning-soft-border" : "bg-background border"}`}
            >
              <div className="text-[11px] text-muted-foreground font-medium uppercase tracking-wide">
                {metric.label}
              </div>
              <div
                className={`text-sm font-bold tabular-nums ${metric.highlight ? "text-warning-soft-foreground" : ""}`}
              >
                {metric.value}
              </div>
            </div>
          ))}
          {model.totalBales === 0 && (
            <Badge className="bg-warning-soft text-warning-soft-foreground border border-warning-soft-border gap-1">
              <AlertTriangle className="w-3 h-3" /> Enter qty to see Extra/Bale
            </Badge>
          )}
        </div>
      </div>
    </div>
  );
}

export function ProfitSummary({ model }: { model: ProfitModel }) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  const summary = model.summary;
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
      <StatCard
        icon={Hash}
        iconBg="bg-blue-500/10 text-blue-500"
        label="Items"
        value={String(summary.selectedCount)}
        sub={`of ${summary.totalItems}`}
      />
      <StatCard
        icon={ShoppingCart}
        iconBg="bg-indigo-500/10 text-indigo-500"
        label="Total Qty"
        value={summary.totalQty.toLocaleString()}
      />
      <StatCard
        icon={CircleDollarSign}
        iconBg="bg-warning-soft text-warning-soft-foreground"
        label="Total Landing Cost"
        value={formatDisplayUsd(summary.totalLandingCost, 2)}
      />
      <StatCard
        icon={TrendingUp}
        iconBg={
          summary.totalCostProfit >= 0
            ? "bg-success-soft text-success-soft-foreground"
            : "bg-destructive-soft text-destructive-soft-foreground"
        }
        label="Cost Profit"
        value={`${summary.totalCostProfit < 0 ? "-" : ""}${formatDisplayUsd(Math.abs(summary.totalCostProfit), 2)}`}
        sub={summary.costProfitPct != null ? `${fmt(Math.abs(summary.costProfitPct), 1)}%` : undefined}
        valueColor={summary.totalCostProfit >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}
      />
      <div className="rounded-xl border bg-card px-4 py-3">
        <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide mb-1.5">Issues</div>
        <div className="space-y-1">
          {summary.losingCount > 0 && <Issue dot="bg-destructive" count={summary.losingCount} label="cost losing" />}
          {summary.noDataCount > 0 && <Issue dot="bg-amber-500" count={summary.noDataCount} label="no data" />}
          {summary.missingPoCount > 0 && (
            <Issue dot="bg-orange-500" count={summary.missingPoCount} label="no PO price" />
          )}
          {summary.noGroupPriceCount > 0 && (
            <Issue dot="bg-amber-400" count={summary.noGroupPriceCount} label="no group price" />
          )}
          {summary.losingCount === 0 &&
            summary.noDataCount === 0 &&
            summary.missingPoCount === 0 &&
            summary.noGroupPriceCount === 0 && (
              <div className="flex items-center gap-1.5">
                <CheckCircle className="w-3.5 h-3.5 text-success-soft-foreground" />
                <span className="text-xs text-success-soft-foreground font-medium">All good</span>
              </div>
            )}
        </div>
      </div>
    </div>
  );
}

function Issue({ dot, count, label }: { dot: string; count: number; label: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className={`w-1.5 h-1.5 rounded-full ${dot} shrink-0`} />
      <span className="text-xs">
        <span className="font-bold">{count}</span> <span className="text-muted-foreground">{label}</span>
      </span>
    </div>
  );
}
