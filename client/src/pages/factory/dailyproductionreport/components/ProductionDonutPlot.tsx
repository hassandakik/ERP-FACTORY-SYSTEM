import { GROUP_LABELS } from "../utils";
import { formatCount } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

type PieSlice = { name: string; value: number; color: string };

/** Space left between neighbouring slices, in percent of the ring. */
const SLICE_GAP = 0.8;

/** Flat donut with the total in its centre. Each slice is an arc of one ring, measured in percent. */
export function ProductionDonutPlot({ slices, total }: { slices: PieSlice[]; total: number }) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const positive = slices.filter((slice) => Number.isFinite(slice.value) && slice.value > 0);
  const sum = positive.reduce((acc, slice) => acc + slice.value, 0);
  const gap = positive.length > 1 ? SLICE_GAP : 0;
  let offset = 0;
  const segments = positive.map((slice) => {
    const share = (slice.value / sum) * 100;
    const start = offset;
    offset += share;
    // A sliver thinner than the gap still has to be visible.
    return { ...slice, share, start, length: Math.max(share - gap, Math.min(share, 0.4)) };
  });

  return (
    <div className="production-donut-area" data-testid="production-donut-plot">
      <svg
        className="production-donut"
        data-testid="production-donut"
        viewBox="0 0 120 120"
        preserveAspectRatio="xMidYMid meet"
        role="group"
        aria-label={t("factory-production.productionDonutChart")}
      >
        <g fill="none" strokeWidth="16" transform="rotate(-90 60 60)">
          {segments.map((segment) => {
            const label = `${GROUP_LABELS[segment.name] ?? segment.name}: ${formatCount(segment.value)} kg (${segment.share.toFixed(1)}%)`;
            return (
              <circle
                key={segment.name}
                className="production-donut-slice"
                data-testid="production-pie-slice"
                cx="60"
                cy="60"
                r="49"
                stroke={segment.color}
                pathLength={100}
                strokeDasharray={`${segment.length.toFixed(3)} ${(100 - segment.length).toFixed(3)}`}
                strokeDashoffset={(-segment.start).toFixed(3)}
                role="img"
                aria-label={label}
                tabIndex={0}
              >
                <title>{label}</title>
              </circle>
            );
          })}
        </g>
      </svg>
      <div className="production-donut-total">
        <span>{tNode("factory-production.kg2", { total: formatCount(total) })}</span>
        <small>{t("factory-production.total")}</small>
      </div>
    </div>
  );
}
