import type { ReactNode } from "react";
import { Factory, Layers3, Trash2 } from "lucide-react";
import type { translatePressingUiText } from "@/i18n/pressingUiTranslations";

export function formatDailyNum(val: number): string {
  if (val === 0) return "0";
  return val % 1 === 0 ? val.toFixed(0) : parseFloat(val.toFixed(3)).toString();
}

export interface DailyStockTotals {
  totalQty: number;
  totalKg: number;
  garbageQty: number;
  garbageKg: number;
  wipersQty: number;
  wipersKg: number;
}

/** Splits the day's rows into produced bales, garbage and wipers. */
export function summarizeDailyStockRows(
  rows: Array<{ category?: string | null; count?: number | string | null; totalKg?: number | string | null }>
): DailyStockTotals {
  const totals = { totalQty: 0, totalKg: 0, garbageQty: 0, garbageKg: 0, wipersQty: 0, wipersKg: 0 };
  for (const row of rows) {
    const cat = (row.category || "").toLowerCase().trim();
    const qty = Number(row.count || 0);
    const kg = parseFloat(String(row.totalKg || "0"));
    if (cat === "garbage") {
      totals.garbageQty += qty;
      totals.garbageKg += kg;
    } else if (cat === "wipers") {
      totals.wipersQty += qty;
      totals.wipersKg += kg;
    } else {
      totals.totalQty += qty;
      totals.totalKg += kg;
    }
  }
  return totals;
}

const TONES = {
  emerald: {
    card: "flex min-w-0 items-center justify-between gap-4 rounded-2xl border border-success-soft-border bg-gradient-to-br from-emerald-500/15 via-card to-card p-4 shadow-sm",
    icon: "rounded-xl bg-success-soft p-3 text-success-soft-foreground",
    qty: "text-2xl font-extrabold tabular-nums",
    divider: "shrink-0 border-l border-success-soft-border pl-4 text-right",
    kg: "block text-xl font-extrabold tabular-nums text-success-soft-foreground",
  },
  amber: {
    card: "flex min-w-0 items-center justify-between gap-4 rounded-2xl border border-warning-soft-border bg-gradient-to-br from-amber-500/15 via-card to-card p-4 shadow-sm",
    icon: "rounded-xl bg-warning-soft p-3 text-warning-soft-foreground",
    qty: "text-2xl font-extrabold tabular-nums text-warning-soft-foreground",
    divider: "shrink-0 border-l border-warning-soft-border pl-4 text-right",
    kg: "block text-xl font-extrabold tabular-nums text-warning-soft-foreground",
  },
  sky: {
    card: "flex min-w-0 items-center justify-between gap-4 rounded-2xl border border-sky-500/25 bg-gradient-to-br from-sky-500/15 via-card to-card p-4 shadow-sm",
    icon: "rounded-xl bg-sky-500/15 p-3 text-sky-500",
    qty: "text-2xl font-extrabold tabular-nums text-sky-600 dark:text-sky-300",
    divider: "shrink-0 border-l border-sky-500/20 pl-4 text-right",
    kg: "block text-xl font-extrabold tabular-nums text-sky-600 dark:text-sky-300",
  },
} as const;

function DailySummaryCard(props: {
  tone: keyof typeof TONES;
  icon: ReactNode;
  testId: string;
  qty: number;
  qtyLabel: string;
  caption: string;
  kg: number;
  weightLabel: string;
}) {
  const tone = TONES[props.tone];
  return (
    <div data-summary-tone={props.tone} className={tone.card}>
      <div className="flex min-w-0 items-center gap-3">
        <span className={tone.icon}>{props.icon}</span>
        <div className="min-w-0">
          <div className="flex items-baseline gap-1.5">
            <strong data-testid={`${props.testId}-qty`} className={tone.qty}>
              {props.qty}
            </strong>
            <span className="text-xs text-muted-foreground">{props.qtyLabel}</span>
          </div>
          <span className="text-xs text-muted-foreground">{props.caption}</span>
        </div>
      </div>
      <div className={tone.divider}>
        <strong data-testid={`${props.testId}-kg`} className={tone.kg}>
          {formatDailyNum(props.kg)} <span className="text-xs">KG</span>
        </strong>
        <span className="text-[11px] text-muted-foreground">{props.weightLabel}</span>
      </div>
    </div>
  );
}

export function DailyStockSummaryView({
  isToday,
  totals,
  t,
}: {
  isToday: boolean;
  totals: DailyStockTotals;
  t: (key: Parameters<typeof translatePressingUiText>[0]) => string;
}) {
  const weightLabel = t("totalWeight");
  return (
    <section
      aria-label={isToday ? "Today's factory production" : "Factory production summary"}
      data-factory-daily-summary="true"
      className="min-w-0 space-y-2"
    >
      <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        {isToday ? "Today" : "Production"}
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3">
        <DailySummaryCard
          tone="emerald"
          icon={<Factory className="h-5 w-5" />}
          testId="text-entry-today"
          qty={totals.totalQty}
          qtyLabel={t("totalBales")}
          caption={t("producedBales")}
          kg={totals.totalKg}
          weightLabel={weightLabel}
        />
        <DailySummaryCard
          tone="amber"
          icon={<Trash2 className="h-5 w-5" />}
          testId="text-entry-today-garbage"
          qty={totals.garbageQty}
          qtyLabel="bales"
          caption="Garbage"
          kg={totals.garbageKg}
          weightLabel={weightLabel}
        />
        <DailySummaryCard
          tone="sky"
          icon={<Layers3 className="h-5 w-5" />}
          testId="text-entry-today-wipers"
          qty={totals.wipersQty}
          qtyLabel="bales"
          caption="Wipers"
          kg={totals.wipersKg}
          weightLabel={weightLabel}
        />
      </div>
    </section>
  );
}
