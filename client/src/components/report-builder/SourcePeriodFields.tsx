import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import type { TemplateBinding } from "@shared/reportBuilder/templateDefinition";
import type { SourceMappingDraft } from "./useSourceMappingDraft";

type SelectablePeriod = Exclude<TemplateBinding["period"]["mode"], "current">;
function isSelectablePeriod(p: string): p is SelectablePeriod {
  return p === "report-date" || p === "month-to-date" || p === "year-to-date" || p === "fixed";
}
export function SourcePeriodFields({ draft }: { draft: SourceMappingDraft }) {
  const { period, setPeriod, from, setFrom, asOf, setAsOf } = draft;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <label>
        Period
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
          <option value="report-date">Report date</option>
          <option value="month-to-date">Month to date</option>
          <option value="year-to-date">Year to date</option>
          <option value="fixed">Fixed dates</option>
        </select>
      </label>
      {(period === "fixed" || period === "report-date") && (
        <label>
          Start date (optional)
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
      )}
      {period === "fixed" && (
        <label>
          End date
          <Input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
        </label>
      )}
    </div>
  );
}

export function FxClosingFields({ draft }: { draft: SourceMappingDraft }) {
  const { fxMode, setFxMode, currency, setCurrency, age, setAge } = draft;
  return (
    <div className="flex flex-wrap gap-2">
      <label>
        FX mode
        <select
          className="block rounded border bg-background p-2"
          value={fxMode}
          onChange={(e) => setFxMode(e.target.value === "native" ? "native" : "translated-usd")}
        >
          <option value="native">Native currency</option>
          <option value="translated-usd">Translated USD</option>
        </select>
      </label>
      {fxMode === "native" ? (
        <label>
          Currency
          <Input maxLength={3} value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} />
        </label>
      ) : (
        <label>
          Maximum rate age (days)
          <NumericInput min={0} max={365} value={age} onChange={(e) => setAge(e.target.value)} />
        </label>
      )}
    </div>
  );
}
