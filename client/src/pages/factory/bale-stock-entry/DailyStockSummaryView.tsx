import type { ReactNode } from "react";
import { Factory, Layers3, Trash2 } from "lucide-react";
import type { translatePressingUiText } from "@/i18n/pressingUiTranslations";
import { StatCard } from "@/components/StatCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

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

/** Produced bales use the brand blue; garbage and wipers keep caution and info tones. */
const TONES = { emerald: "primary", amber: "warning", sky: "info" } as const;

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
  return (
    <StatCard
      compact
      title={props.caption}
      value={<span data-testid={`${props.testId}-qty`}>{props.qty}</span>}
      unit={props.qtyLabel}
      icon={props.icon}
      tone={TONES[props.tone]}
      footer={
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-muted-foreground">{props.weightLabel}</span>
          <strong data-testid={`${props.testId}-kg`} className="tabular-nums">
            {formatDailyNum(props.kg)} KG
          </strong>
        </span>
      }
    />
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
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  const weightLabel = t("totalWeight");
  return (
    <section
      aria-label={
        isToday ? mt("factory-production.todaySFactoryProduction") : mt("factory-production.factoryProductionSummary")
      }
      data-factory-daily-summary="true"
      className="min-w-0 space-y-2"
    >
      <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        {isToday ? mt("factory-production.today") : mt("factory-production.production")}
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
          caption={mt("factory-production.garbage")}
          kg={totals.garbageKg}
          weightLabel={weightLabel}
        />
        <DailySummaryCard
          tone="sky"
          icon={<Layers3 className="h-5 w-5" />}
          testId="text-entry-today-wipers"
          qty={totals.wipersQty}
          qtyLabel="bales"
          caption={mt("factory-production.wipers")}
          kg={totals.wipersKg}
          weightLabel={weightLabel}
        />
      </div>
    </section>
  );
}
