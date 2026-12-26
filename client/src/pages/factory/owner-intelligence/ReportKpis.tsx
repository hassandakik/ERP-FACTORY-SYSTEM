import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  CalendarDays,
  Clock,
  Coins,
  Equal,
  ListChecks,
  type LucideIcon,
  Package,
  Scale,
  Target,
} from "lucide-react";
import type { ReportKpi, ValueSource } from "@shared/factoryIntelligence/report";
import { StatCard, type StatValueTone } from "@/components/StatCard";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { cn } from "@/lib/utils";
import { type CellFormat, MISSING, useCellFormat } from "./useCellFormat";

const TONE: Record<NonNullable<ReportKpi["tone"]>, StatValueTone> = {
  good: "success",
  bad: "destructive",
  warn: "warning",
};
const ICON: Record<ReportKpi["kind"], LucideIcon> = {
  money: Banknote,
  rate: Coins,
  kg: Scale,
  bales: Package,
  count: ListChecks,
  percent: Target,
  hours: Clock,
  days: CalendarDays,
  text: Clock,
  date: CalendarDays,
};
const TEXT_TONE = {
  good: "text-success",
  bad: "text-destructive",
  warn: "text-warning-soft-foreground",
} as const;

function useSourceText() {
  const { t } = useModuleTranslation(factoryCatalog);
  return {
    recorded: t("factory.ownerIntelligence.recorded"),
    estimated: t("factory.ownerIntelligence.estimated"),
    simulated: t("factory.ownerIntelligence.simulated"),
  } satisfies Record<ValueSource, string>;
}

/** Whether a number is stored data, an estimate or a what-if result is always said in words. */
export function SourceBadge({ source }: { source: ValueSource }) {
  const text = useSourceText()[source];
  return (
    <Badge variant={{ recorded: "muted", estimated: "info", simulated: "warning" }[source] as "muted"}>{text}</Badge>
  );
}

function changeOf(kpi: ReportKpi, format: CellFormat) {
  if (typeof kpi.previous !== "number" || typeof kpi.value !== "number" || kpi.previous === 0) return undefined;
  const percent = ((kpi.value - kpi.previous) / Math.abs(kpi.previous)) * 100;
  return {
    up: percent > 0,
    same: percent === 0,
    text: `${percent > 0 ? "+" : ""}${format.cell(percent, "percent")}`,
    previous: format.cell(kpi.previous, kpi.kind),
  };
}

/** The text, unit, colour and comparison of one figure, the same in both sizes. */
function useFigure(comparison?: string) {
  const { t } = useModuleTranslation(factoryCatalog);
  const format = useCellFormat();
  return (kpi: ReportKpi) => {
    const change = changeOf(kpi, format);
    const text = format.cell(kpi.value, kpi.kind);
    const missing = text === MISSING;
    const units: Partial<Record<ReportKpi["kind"], string>> = {
      kg: "KG",
      bales: t("factory.ownerIntelligence.bales2"),
      days: t("factory.ownerIntelligence.days"),
    };
    const before = () => {
      if (!change) return undefined;
      if (kpi.source === "simulated") return t("factory.ownerIntelligence.currentValue", { value: change.previous });
      if (comparison) return `${comparison}: ${change.previous}`;
      return t("factory.ownerIntelligence.previousPeriodValue", { value: change.previous });
    };
    return {
      text,
      missing,
      change,
      unit: missing ? undefined : units[kpi.kind],
      tone: kpi.tone ? TONE[kpi.tone] : ("default" as const),
      hint: missing ? t("factory.ownerIntelligence.notEnoughData") : before(),
    };
  };
}

type Figure = ReturnType<ReturnType<typeof useFigure>>;

function ChangeText({ change, className }: { change: NonNullable<Figure["change"]>; className?: string }) {
  const Arrow = change.same ? Equal : change.up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 font-medium tabular-nums", className)}>
      <Arrow className="h-3 w-3" aria-hidden="true" />
      {change.text}
    </span>
  );
}

/** A small figure: its name and value on one line, so many of them read like a list and not like a wall. */
function SmallFigure({ kpi, figure, onOpen }: { kpi: ReportKpi; figure: Figure; onOpen: () => void }) {
  const source = useSourceText()[kpi.source];
  return (
    <button
      type="button"
      onClick={onOpen}
      title={kpi.note}
      data-testid={`kpi-${kpi.id}`}
      className="flex min-w-0 items-baseline justify-between gap-3 rounded-md px-2 py-2 text-start hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <span className="min-w-0">
        <span className="block text-sm wrap-break-word">{kpi.label}</span>
        <span className="block text-xs text-muted-foreground">{figure.hint ?? source}</span>
      </span>
      <span className="shrink-0 text-end">
        <span className={cn("block font-semibold tabular-nums", kpi.tone && TEXT_TONE[kpi.tone])}>
          {figure.text}
          {figure.unit && <span className="ms-1 text-xs font-normal text-muted-foreground">{figure.unit}</span>}
        </span>
        {figure.change && (
          <span className="block text-xs text-muted-foreground">
            <ChangeText change={figure.change} />
          </span>
        )}
      </span>
    </button>
  );
}

const LARGE = 4;
const COLUMNS: Partial<Record<number, string>> = { 1: "", 2: "", 3: "sm:grid-cols-3", 5: "xl:grid-cols-5", 6: "md:grid-cols-3 2xl:grid-cols-6" };

/** The marked figures large; a page that marks none shows its first ones large. */
export function splitKpis(kpis: readonly ReportKpi[]) {
  const marked = kpis.filter((kpi) => kpi.primary);
  const large = marked.length > 0 ? marked : kpis.slice(0, LARGE);
  return { large, small: kpis.filter((kpi) => !large.includes(kpi)) };
}

type Props = { kpis: readonly ReportKpi[]; comparison?: string; onOpen: (kpi: ReportKpi) => void };

export function ReportKpis({ kpis, comparison, onOpen }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const figureOf = useFigure(comparison);
  const { large, small } = splitKpis(kpis);
  return (
    <div className="space-y-3" data-testid="intelligence-kpis">
      <div className={cn("grid grid-cols-2 gap-2 sm:gap-3", COLUMNS[large.length] ?? "xl:grid-cols-4")}>
        {large.map((kpi) => {
          const figure = figureOf(kpi);
          return (
            <StatCard
              key={kpi.id}
              title={kpi.label}
              value={figure.text}
              unit={figure.unit}
              valueTone={figure.tone}
              icon={ICON[kpi.kind]}
              tone={kpi.tone ? TONE[kpi.tone] : "primary"}
              compact
              hint={
                <>
                  {figure.change && <ChangeText change={figure.change} className="me-2" />}
                  {figure.hint}
                </>
              }
              footer={<SourceBadge source={kpi.source} />}
              onClick={() => onOpen(kpi)}
              data-testid={`kpi-${kpi.id}`}
            />
          );
        })}
      </div>
      {small.length > 0 && (
        <Card className="p-2 sm:p-3">
          <h2 className="px-2 pb-1 text-sm font-medium text-muted-foreground">
            {t("factory.ownerIntelligence.moreFigures")}
          </h2>
          <div className="grid gap-x-4 sm:grid-cols-2 xl:grid-cols-3">
            {small.map((kpi) => (
              <SmallFigure key={kpi.id} kpi={kpi} figure={figureOf(kpi)} onOpen={() => onOpen(kpi)} />
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
