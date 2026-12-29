import { GROUP_LABELS } from "../utils";
import { formatCount } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

type PieSlice = { name: string; value: number; color: string };

// A fixed logical drawing area scales uniformly with the available width.
const CENTER = 60;
const OUTER = 58;
const INNER = 42;

function point(angle: number, radius: number) {
  const radians = (angle * Math.PI) / 180;
  return `${(CENTER + radius * Math.cos(radians)).toFixed(4)} ${(CENTER + radius * Math.sin(radians)).toFixed(4)}`;
}

// Split a full circle (or any arc over 180 degrees) into valid SVG arcs.
function arc(start: number, end: number, radius: number): string {
  const distance = end - start;
  if (Math.abs(distance) <= 180) {
    return `A ${radius} ${radius} 0 0 ${distance >= 0 ? 1 : 0} ${point(end, radius)}`;
  }
  const mid = start + distance / 2;
  return `${arc(start, mid, radius)} ${arc(mid, end, radius)}`;
}

function ringPart(start: number, end: number) {
  return `M ${point(start, OUTER)} ${arc(start, end, OUTER)} L ${point(end, INNER)} ${arc(end, start, INNER)} Z`;
}

/** A flat ring of the slices with their total in the middle. */
export function ProductionDonutPlot({ slices, total }: { slices: PieSlice[]; total: number }) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const positive = slices.filter((slice) => Number.isFinite(slice.value) && slice.value > 0);
  const sum = positive.reduce((acc, slice) => acc + slice.value, 0);
  let angle = -90;
  const segments = positive.map((slice, index) => {
    const start = angle;
    const end = index === positive.length - 1 ? 270 : start + (slice.value / sum) * 360;
    angle = end;
    return { ...slice, start, end };
  });

  return (
    <div className="relative mx-auto w-full max-w-[9rem]" data-testid="production-donut-plot">
      <svg
        className="block h-auto w-full"
        data-testid="production-donut"
        viewBox="0 0 120 120"
        preserveAspectRatio="xMidYMid meet"
        role="group"
        aria-label={t("factory-production.productionPieChart")}
      >
        {segments.map((segment) => {
          const label = `${GROUP_LABELS[segment.name] ?? segment.name}: ${formatCount(segment.value)} kg (${((segment.value / sum) * 100).toFixed(1)}%)`;
          return (
            <path
              key={segment.name}
              className="stroke-card outline-hidden transition-opacity hover:opacity-80 focus-visible:stroke-ring"
              data-testid="production-pie-slice"
              d={ringPart(segment.start, segment.end)}
              fill={segment.color}
              strokeWidth={segments.length > 1 ? 1.5 : 0}
              role="img"
              aria-label={label}
              tabIndex={0}
            >
              <title>{label}</title>
            </path>
          );
        })}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-base font-semibold tabular-nums">
          {tNode("factory-production.kg2", { total: formatCount(total) })}
        </span>
        <span className="text-xs text-muted-foreground">{t("factory-production.total")}</span>
      </div>
    </div>
  );
}
