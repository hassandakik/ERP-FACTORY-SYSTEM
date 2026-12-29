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
          <li key={slice.name} className="production-premium-legend-row flex items-center gap-2.5 py-2 text-sm">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: slice.color }} aria-hidden="true" />
            <span className="production-premium-legend-name min-w-0 flex-1">
              {GROUP_LABELS[slice.name] ?? slice.name}
            </span>
            <span className="production-premium-legend-weight text-muted-foreground tabular-nums">
              {tNode("factory-production.kg", { round: formatNumber(Math.round(slice.value)) })}
            </span>
            <span className="production-premium-legend-percentage w-13 text-end font-medium tabular-nums">
              {percentage}%
            </span>
          </li>
        );
      })}
    </>
  );
}
