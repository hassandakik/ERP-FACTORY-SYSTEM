import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import type { TemplateBinding } from "@shared/reportBuilder/templateDefinition";
import type { SourceMappingDraft } from "./useSourceMappingDraft";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderCatalog } from "@/i18n/catalog/report-builder";

type SelectablePeriod = Exclude<TemplateBinding["period"]["mode"], "current">;
function isSelectablePeriod(p: string): p is SelectablePeriod {
  return p === "report-date" || p === "month-to-date" || p === "year-to-date" || p === "fixed";
}
export function SourcePeriodFields({ draft }: { draft: SourceMappingDraft }) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const { period, setPeriod, from, setFrom, asOf, setAsOf } = draft;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <label>
        {t("report-builder.period")}
        <select
          className="block w-full rounded border bg-background p-2"
          value={period}
          onChange={(e) => {
            const p = e.target.value;
            if (isSelectablePeriod(p)) {
              setPeriod(p);
              setFrom("");
            }
          }}
        >
          <option value="report-date">{t("report-builder.reportDate")}</option>
          <option value="month-to-date">{t("report-builder.monthDate")}</option>
          <option value="year-to-date">{t("report-builder.yearDate")}</option>
          <option value="fixed">{t("report-builder.fixedDates")}</option>
        </select>
      </label>
      {(period === "fixed" || period === "report-date") && (
        <label>
          {t("report-builder.startDateOptional")}
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
      )}
      {period === "fixed" && (
        <label>
          {t("report-builder.endDate")}
          <Input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
        </label>
      )}
    </div>
  );
}

export function FxClosingFields({ draft }: { draft: SourceMappingDraft }) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const { fxMode, setFxMode, currency, setCurrency, age, setAge } = draft;
  return (
    <div className="flex flex-wrap gap-2">
      <label>
        {t("report-builder.fxMode")}
        <select
          className="block rounded border bg-background p-2"
          value={fxMode}
          onChange={(e) => setFxMode(e.target.value === "native" ? "native" : "translated-usd")}
        >
          <option value="native">{t("report-builder.nativeCurrency")}</option>
          <option value="translated-usd">{t("report-builder.translatedUsd")}</option>
        </select>
      </label>
      {fxMode === "native" ? (
        <label>
          {t("report-builder.currency")}
          <Input maxLength={3} value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} />
        </label>
      ) : (
        <label>
          {t("report-builder.maximumRateAgeDays")}
          <NumericInput min={0} max={365} value={age} onChange={(e) => setAge(e.target.value)} />
        </label>
      )}
    </div>
  );
}
