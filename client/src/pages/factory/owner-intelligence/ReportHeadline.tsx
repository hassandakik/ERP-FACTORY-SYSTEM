import { CheckCircle2, CircleAlert, Gauge, TriangleAlert } from "lucide-react";
import type { ReportHeadline as Headline } from "@shared/factoryIntelligence/report";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useFormatters } from "@/lib/format";
import { useCellFormat } from "./useCellFormat";

const LOOK = {
  good: {
    icon: CheckCircle2,
    edge: "border-s-success",
    chip: "bg-success-soft text-success-soft-foreground",
    bar: "bg-success",
  },
  warn: {
    icon: TriangleAlert,
    edge: "border-s-warning",
    chip: "bg-warning-soft text-warning-soft-foreground",
    bar: "bg-warning",
  },
  bad: {
    icon: CircleAlert,
    edge: "border-s-destructive",
    chip: "bg-destructive-soft text-destructive-soft-foreground",
    bar: "bg-destructive",
  },
  none: { icon: Gauge, edge: "border-s-primary", chip: "bg-primary/10 text-primary", bar: "bg-primary" },
} as const;

const UNIT: Partial<Record<Headline["kind"], string>> = { kg: "KG" };

function Goal({ progress, bar }: { progress: NonNullable<Headline["progress"]>; bar: string }) {
  const { cell } = useCellFormat();
  const { formatPercent } = useFormatters();
  const percent = progress.goal > 0 ? (progress.value / progress.goal) * 100 : 0;
  const width = Math.min(100, Math.max(0, percent));
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 text-muted-foreground">{progress.label}</span>
        <span className="shrink-0 font-semibold tabular-nums">
          {formatPercent(percent, { maximumFractionDigits: 0 })}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={progress.label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(width)}
        className="h-3 overflow-hidden rounded-full bg-muted"
      >
        <div className={cn("h-full rounded-full", bar)} style={{ width: `${width}%` }} />
      </div>
      <p className="text-end text-xs text-muted-foreground tabular-nums">
        {cell(progress.value, progress.kind)} / {cell(progress.goal, progress.kind)} {UNIT[progress.kind]}
      </p>
    </div>
  );
}

/** What the page says first, readable from across a desk. */
export function ReportHeadline({ headline }: { headline: Headline }) {
  const { cell } = useCellFormat();
  const { icon: Icon, edge, chip, bar } = LOOK[headline.tone ?? "none"];
  return (
    <Card className={cn("border-s-4 p-4 sm:p-5", edge)} data-testid="report-headline">
      <div
        className={cn("grid items-center gap-4", headline.progress && "md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]")}
      >
        <div className="flex min-w-0 items-start gap-3 sm:gap-4">
          <span
            className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full sm:h-12 sm:w-12", chip)}
          >
            <Icon className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium text-muted-foreground">{headline.label}</p>
            <p className="text-3xl font-bold tracking-tight wrap-break-word tabular-nums sm:text-4xl">
              {cell(headline.value, headline.kind)}
              {headline.value !== null && UNIT[headline.kind] && (
                <span className="ms-1.5 text-lg font-medium text-muted-foreground">{UNIT[headline.kind]}</span>
              )}
            </p>
            <p className="mt-1 text-sm">
              <bdi>{headline.text}</bdi>
            </p>
          </div>
        </div>
        {headline.progress && <Goal progress={headline.progress} bar={bar} />}
      </div>
    </Card>
  );
}
