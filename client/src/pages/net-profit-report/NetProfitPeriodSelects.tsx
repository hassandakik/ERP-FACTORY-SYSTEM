import type { Dispatch, SetStateAction } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { netProfitReportCatalog } from "@/i18n/catalog/net-profit-report";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { MONTH_NAMES, PERIODS, type Period } from "./useNetProfitReportState";

/** Month and year for the "specific month" period. */
export function SpecificMonthSelects({
  month,
  onMonthChange,
  year,
  onYearChange,
  yearOptions,
}: {
  month: number;
  onMonthChange: (month: number) => void;
  year: number;
  onYearChange: (year: number) => void;
  yearOptions: readonly number[];
}) {
  const { t } = useModuleTranslation(netProfitReportCatalog);
  return (
    <>
      <Select value={String(month)} onValueChange={(v) => onMonthChange(Number(v))}>
        <SelectTrigger className="w-36" aria-label={t("net-profit-report.month")} data-testid="select-month">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {MONTH_NAMES.map((name, i) => (
            <SelectItem key={i + 1} value={String(i + 1)} data-testid={`option-month-${i + 1}`}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={String(year)} onValueChange={(v) => onYearChange(Number(v))}>
        <SelectTrigger className="w-28" aria-label={t("net-profit-report.year")} data-testid="select-year">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {yearOptions.map((y) => (
            <SelectItem key={y} value={String(y)} data-testid={`option-year-${y}`}>
              {y}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}

export function SelectPeriodSection({
  period,
  setPeriod,
}: {
  period: string;
  setPeriod: Dispatch<SetStateAction<Period>>;
}) {
  const { t } = useModuleTranslation(netProfitReportCatalog);
  return (
    <Select value={period} onValueChange={(v) => setPeriod(v as Period)}>
      <SelectTrigger className="w-36" aria-label={t("net-profit-report.period")} data-testid="select-period">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {PERIODS.map((p) => (
          <SelectItem key={p.value} value={p.value} data-testid={`option-period-${p.value}`}>
            {p.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
