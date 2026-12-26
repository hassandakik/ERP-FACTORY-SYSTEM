import { GROUP_LABELS } from "../utils";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

/** One legend row per slice: colour, name, share and weight. */
export function ProductionDonutLegend({
  slices,
  total,
}: {
  slices: { name: string; value: number; color: string }[];
  total: number;
}) {
  const { tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <>
      {slices.map((slice) => {
        const percentage = ((slice.value / total) * 100).toFixed(1);
        return (
          <li key={slice.name} className="production-premium-legend-row">
            <span className="h-2 w-2 shrink-0 rounded-xs" style={{ background: slice.color }} aria-hidden="true" />
            <span className="production-premium-legend-name text-xs font-medium text-foreground">
              {GROUP_LABELS[slice.name] ?? slice.name}
            </span>
            <span className="production-premium-legend-percentage text-xs font-semibold text-foreground tabular-nums">
              {percentage}%
            </span>
            <span className="production-premium-legend-weight text-xs text-muted-foreground tabular-nums">
              {tNode("factory-production.kg", { round: formatNumber(Math.round(slice.value)) })}
            </span>
          </li>
        );
      })}
    </>
  );
}
