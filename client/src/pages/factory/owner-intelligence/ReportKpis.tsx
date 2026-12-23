import type { ReportKpi, ValueSource } from "@shared/factoryIntelligence/report";
import { StatCard, type StatValueTone } from "@/components/StatCard";
import { Badge } from "@/components/ui/badge";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { type CellFormat, MISSING, useCellFormat } from "./useCellFormat";

const TONE: Record<NonNullable<ReportKpi["tone"]>, StatValueTone> = {
  good: "success",
  bad: "destructive",
  warn: "warning",
};

/** Whether a number is stored data, an estimate or a what-if result is always said in words. */
export function SourceBadge({ source }: { source: ValueSource }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const text = {
    recorded: t("factory.ownerIntelligence.recorded"),
    estimated: t("factory.ownerIntelligence.estimated"),
    simulated: t("factory.ownerIntelligence.simulated"),
  }[source];
  return (
    <Badge variant={{ recorded: "muted", estimated: "info", simulated: "warning" }[source] as "muted"}>{text}</Badge>
  );
}

function changeOf(kpi: ReportKpi, format: CellFormat) {
  if (typeof kpi.previous !== "number" || typeof kpi.value !== "number" || kpi.previous === 0) return undefined;
  const percent = ((kpi.value - kpi.previous) / Math.abs(kpi.previous)) * 100;
  return {
    text: `${percent > 0 ? "+" : ""}${format.cell(percent, "percent")}`,
    previous: format.cell(kpi.previous, kpi.kind),
  };
}

export function ReportKpis({ kpis, onOpen }: { kpis: readonly ReportKpi[]; onOpen: (kpi: ReportKpi) => void }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const format = useCellFormat();
  return (
    <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3 2xl:grid-cols-4" data-testid="intelligence-kpis">
      {kpis.map((kpi) => {
        const change = changeOf(kpi, format);
        const text = format.cell(kpi.value, kpi.kind);
        const unit =
          text === MISSING
            ? undefined
            : { kg: "KG", bales: t("factory.ownerIntelligence.bales2"), days: t("factory.ownerIntelligence.days") }[
                kpi.kind as "kg"
              ];
        return (
          <StatCard
            key={kpi.id}
            compact
            title={kpi.label}
            value={text}
            unit={unit}
            valueTone={kpi.tone ? TONE[kpi.tone] : "default"}
            hint={
              text === MISSING
                ? t("factory.ownerIntelligence.notEnoughData")
                : change &&
                  t(
                    kpi.source === "simulated"
                      ? "factory.ownerIntelligence.currentValue"
                      : "factory.ownerIntelligence.previousPeriodValue",
                    { value: change.previous }
                  )
            }
            change={change?.text}
            footer={<SourceBadge source={kpi.source} />}
            onClick={() => onOpen(kpi)}
            data-testid={`kpi-${kpi.id}`}
          />
        );
      })}
    </div>
  );
}
