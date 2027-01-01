import { GROUP_LABELS } from "../utils";
import { useId } from "react";
import { formatCount } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

type PieSlice = { name: string; value: number; color: string };

// A fixed logical drawing area scales uniformly with the available width.
// The entire elliptical top and extruded front wall fit inside its viewBox.
const CX = 76;
const CY = 49;
const RX = 70;
const RY = 40;
const DEPTH = 16;

function point(angle: number, depth = 0) {
  const radians = (angle * Math.PI) / 180;
  return `${(CX + RX * Math.cos(radians)).toFixed(4)} ${(CY + RY * Math.sin(radians) + depth).toFixed(4)}`;
}

// Split a full circle (or any arc over 180 degrees) into valid SVG arcs.
function arc(start: number, end: number, depth = 0): string {
  const distance = end - start;
  if (Math.abs(distance) <= 180) {
    return `A ${RX} ${RY} 0 0 ${distance >= 0 ? 1 : 0} ${point(end, depth)}`;
  }
  const mid = start + distance / 2;
  return `${arc(start, mid, depth)} ${arc(mid, end, depth)}`;
}

function sector(start: number, end: number) {
  return `M ${CX} ${CY} L ${point(start)} ${arc(start, end)} Z`;
}

function frontWall(start: number, end: number) {
  const from = Math.max(0, start);
  const to = Math.min(180, end);
  if (to <= from) return null;
  return `M ${point(from)} ${arc(from, to)} L ${point(to, DEPTH)} ${arc(to, from, DEPTH)} Z`;
}

function shade(color: string, amount: number) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return color;
  const target = amount < 0 ? 0 : 255;
  const ratio = Math.abs(amount);
  const rgb = [1, 3, 5].map((offset) => {
    const channel = parseInt(color.slice(offset, offset + 2), 16);
    return Math.round(channel + (target - channel) * ratio)
      .toString(16)
      .padStart(2, "0");
  });
  return "#" + rgb.join("");
}

/** Shared full 3D-style pie (legacy export name kept for callers). */
export function ProductionDonutPlot({ slices, total }: { slices: PieSlice[]; total: number }) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const id = "production-pie-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const positive = slices.filter((slice) => Number.isFinite(slice.value) && slice.value > 0);
  const sum = positive.reduce((acc, slice) => acc + slice.value, 0);
  let angle = -90;
  const segments = positive.map((slice, index) => {
    const start = angle;
    const end = index === positive.length - 1 ? 270 : start + (slice.value / sum) * 360;
    angle = end;
    return { ...slice, start, end, wall: frontWall(start, end), gradient: `${id}-${index}` };
  });

  return (
    <div className="mx-auto w-full min-w-0 max-w-36" data-testid="production-donut-plot">
      <svg
        className="block h-auto w-full"
        data-testid="production-pie-3d"
        viewBox="0 0 152 116"
        preserveAspectRatio="xMidYMin meet"
        role="group"
        aria-label={t("factory-production.production3dPieChart")}
      >
        <defs>
          {segments.map((segment) => (
            <linearGradient key={segment.name} id={segment.gradient} x1="0" y1="0" x2="0.4" y2="1">
              <stop offset="0%" stopColor={shade(segment.color, 0.18)} />
              <stop offset="100%" stopColor={shade(segment.color, -0.06)} />
            </linearGradient>
          ))}
        </defs>
        <ellipse cx={CX} cy={CY + RY + DEPTH + 3} rx="62" ry="4" fill="#000" opacity="0.16" aria-hidden="true" />
        <g aria-hidden="true" pointerEvents="none">
          {segments.map(
            (segment) =>
              segment.wall && (
                <path
                  key={segment.name}
                  d={segment.wall}
                  fill={shade(segment.color, -0.35)}
                  data-testid="production-pie-wall"
                />
              )
          )}
        </g>
        {segments.map((segment) => {
          const label = `${GROUP_LABELS[segment.name] ?? segment.name}: ${formatCount(segment.value)} kg (${((segment.value / sum) * 100).toFixed(1)}%)`;
          return (
            <path
              key={segment.name}
              className="outline-hidden hover:brightness-110 focus-visible:stroke-foreground focus-visible:stroke-2 focus-visible:brightness-110"
              data-testid="production-pie-slice"
              d={sector(segment.start, segment.end)}
              fill={`url(#${segment.gradient})`}
              stroke={shade(segment.color, -0.17)}
              strokeWidth="0.65"
              role="img"
              aria-label={label}
              tabIndex={0}
            >
              <title>{label}</title>
            </path>
          );
        })}
      </svg>
      <div className="flex flex-wrap items-baseline justify-center gap-x-1 text-sm font-extrabold tabular-nums">
        <span>{tNode("factory-production.kg2", { total: formatCount(total) })}</span>
        <small className="text-xs font-medium text-muted-foreground">{t("factory-production.total")}</small>
      </div>
    </div>
  );
}
