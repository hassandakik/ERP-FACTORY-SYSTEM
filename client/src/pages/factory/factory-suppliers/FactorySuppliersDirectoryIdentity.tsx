// Extracted from ./FactorySuppliersDirectoryView.tsx
import { Calendar, Package, Weight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { type SuppliersModel } from "./FactorySuppliersDirectoryMetric";
import type { SupplierWithBalance } from "@/pages/factory/factory-suppliers/factorySupplierTypes";

export function FactorySuppliersDirectoryIdentity({
  isBroker,
  supplier,
  otwCount,
  kgNumber,
  model,
}: {
  isBroker: boolean;
  supplier: SupplierWithBalance;
  otwCount: number;
  kgNumber: number;
  model: { model: SuppliersModel }["model"];
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3 ps-1.5">
      <div
        className={
          isBroker
            ? "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-sm font-bold text-white shadow-sm"
            : "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 text-sm font-bold text-white shadow-sm"
        }
        aria-hidden="true"
      >
        {supplier.name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((part) => part.charAt(0))
          .join("")
          .toUpperCase()}
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 font-semibold text-foreground dark:text-white">
          <span className="break-words">{supplier.name}</span>
          {isBroker && (
            <Badge
              variant="secondary"
              className="border border-border bg-muted text-foreground dark:border-[hsl(var(--factory-hue)_30%_39%)] dark:bg-[hsl(var(--factory-hue)_38%_25%)]"
            >
              Broker
            </Badge>
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground sm:text-sm">
          <span className="flex items-center gap-1">
            <Package className="h-3.5 w-3.5" aria-hidden="true" />
            {supplier.totalContainers} containers
          </span>
          {otwCount > 0 && (
            <Badge
              variant="outline"
              className="border-warning-soft-border bg-warning-soft text-[11px] font-semibold text-warning-soft-foreground"
            >
              {otwCount} OTW
            </Badge>
          )}
          {kgNumber > 0 && (
            <span className="flex items-center gap-1">
              <Weight className="h-3.5 w-3.5" aria-hidden="true" />
              {model.formatKg(supplier.totalKg)}
            </span>
          )}
          <span className="flex items-center gap-1">
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            Last: {supplier.lastContainerDate ? model.formatDate(supplier.lastContainerDate) : "—"}
          </span>
        </div>
      </div>
    </div>
  );
}
