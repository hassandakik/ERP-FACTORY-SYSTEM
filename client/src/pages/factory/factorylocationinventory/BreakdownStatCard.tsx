// Extracted from ./FactoryLocationInventoryProductView.tsx
import { type ReactNode } from "react";
import type { useFactoryLocationInventory } from "./FactoryLocationInventoryModel";
import { StatCard, statToneFromClass } from "@/components/StatCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

export type FactoryLocationInventoryModel = ReturnType<typeof useFactoryLocationInventory>;

type BreakdownStatCardProps = {
  icon: ReactNode;
  label: string;
  total: string;
  regular: string;
  special: string;
  unit: string;
  accent: string;
};

export function BreakdownStatCard({ icon, label, total, regular, special, unit, accent }: BreakdownStatCardProps) {
  const { tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <StatCard
      compact
      title={label}
      value={total}
      icon={icon}
      tone={statToneFromClass(accent)}
      data-testid={`stat-${label.replace(/\s+/g, "-").toLowerCase()}`}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <div className="min-w-0">
            <div className="text-[11px] leading-tight text-muted-foreground">
              {tNode("factory-stock.regular", { unit })}
            </div>
            <div className="mt-0.5 text-sm font-semibold tabular-nums">{regular}</div>
          </div>
          <div className="min-w-0 border-s ps-2">
            <div className="text-[11px] leading-tight text-muted-foreground">
              {tNode("factory-stock.wipersGarbage", { unit })}
            </div>
            <div className="mt-0.5 text-sm font-semibold tabular-nums">{special}</div>
          </div>
        </div>
      }
    />
  );
}
