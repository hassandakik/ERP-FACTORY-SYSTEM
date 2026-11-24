import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ReportSourceColumn } from "@shared/reportBuilder/dataSources";
import type { TemplateTable } from "@shared/reportBuilder/templateDefinition";

type TableTotal = TemplateTable["totals"][number];
type UnitKind = "quantity" | "currency";
interface TotalInput {
  operation: "count" | "sum";
  targetField: string;
  unitKind: UnitKind;
  unit: string;
  currencyField: string;
}
function buildTotal({ operation, targetField, unitKind, unit, currencyField }: TotalInput): TableTotal {
  if (operation === "count") return { operation, targetField };
  return {
    operation,
    targetField,
    unit:
      unitKind === "quantity"
        ? { kind: unitKind, label: unit }
        : { kind: unitKind, code: unit.toUpperCase(), currencyField },
  };
}
function totalSummary(t: TableTotal): string {
  if (t.operation !== "sum") return "";
  return " · " + (t.unit.kind === "currency" ? t.unit.code : t.unit.label);
}
function isNumericOutput(columns: readonly ReportSourceColumn[], field: string): boolean {
  return columns.some((v) => v.key === field && (v.type === "integer" || v.type === "decimal"));
}

function TotalList({ draft, update }: { draft: TemplateTable; update: (patch: Partial<TemplateTable>) => void }) {
  return (
    <>
      {draft.totals.map((t) => (
        <div key={t.targetField} className="flex justify-between gap-2 text-sm">
          <span>
            {t.targetField} · {t.operation}
            {totalSummary(t)}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => update({ totals: draft.totals.filter((v) => v.targetField !== t.targetField) })}
          >
            Remove
          </Button>
        </div>
      ))}
    </>
  );
}
interface UnitProps {
  columns: readonly ReportSourceColumn[];
  unitKind: UnitKind;
  onUnitKind: (kind: UnitKind) => void;
  unit: string;
  onUnit: (unit: string) => void;
  currencyField: string;
  onCurrencyField: (field: string) => void;
}
function TotalUnitFields({ columns, unitKind, onUnitKind, unit, onUnit, currencyField, onCurrencyField }: UnitProps) {
  return (
    <>
      <select
        aria-label="Total unit kind"
        className="w-full rounded border bg-background p-2"
        value={unitKind}
        onChange={(e) => onUnitKind(e.target.value === "quantity" ? "quantity" : "currency")}
      >
        <option value="currency">Currency</option>
        <option value="quantity">Quantity</option>
      </select>
      <Input
        aria-label={unitKind === "currency" ? "Currency code" : "Quantity unit"}
        value={unit}
        onChange={(e) => onUnit(e.target.value)}
      />
      {unitKind === "currency" && (
        <select
          aria-label="Currency field"
          className="w-full rounded border bg-background p-2"
          value={currencyField}
          onChange={(e) => onCurrencyField(e.target.value)}
        >
          <option value="">Choose currency field</option>
          {columns
            .filter((c) => c.type === "text")
            .map((c) => (
              <option key={c.key}>{c.key}</option>
            ))}
        </select>
      )}
    </>
  );
}
interface Props {
  columns: readonly ReportSourceColumn[];
  draft: TemplateTable;
  update: (patch: Partial<TemplateTable>) => void;
  setError: (message: string) => void;
}
export function TableTotalsEditor({ columns, draft, update, setError }: Props) {
  const [totalField, setTotalField] = useState(""),
    [operation, setOperation] = useState<"count" | "sum">("sum");
  const [unitKind, setUnitKind] = useState<UnitKind>("currency"),
    [unit, setUnit] = useState(""),
    [currencyField, setCurrencyField] = useState("");
  function addTotal() {
    const target = draft.columns.find((c, i) => i > 0 && c.field === totalField);
    if (!target) {
      setError("Choose a numeric column other than the first.");
      return;
    }
    const total = buildTotal({ operation, targetField: target.field, unitKind, unit, currencyField });
    update({ totals: [...draft.totals.filter((t) => t.targetField !== target.field), total] });
    setError("");
  }
  return (
    <div className="space-y-2 border-t pt-3">
      <h3 className="font-medium">Totals and units</h3>
      <TotalList draft={draft} update={update} />
      <select
        aria-label="Total target"
        className="w-full rounded border bg-background p-2"
        value={totalField}
        onChange={(e) => setTotalField(e.target.value)}
      >
        <option value="">Choose numeric output column</option>
        {draft.columns
          .slice(1)
          .filter((c) => isNumericOutput(columns, c.field))
          .map((c) => (
            <option key={c.field} value={c.field}>
              {c.header}
            </option>
          ))}
      </select>
      <select
        aria-label="Total operation"
        className="w-full rounded border bg-background p-2"
        value={operation}
        onChange={(e) => setOperation(e.target.value === "count" ? "count" : "sum")}
      >
        <option value="sum">Sum</option>
        <option value="count">Record count</option>
      </select>
      {operation === "sum" && (
        <TotalUnitFields
          columns={columns}
          unitKind={unitKind}
          onUnitKind={(kind) => {
            setUnitKind(kind);
            setUnit("");
          }}
          unit={unit}
          onUnit={setUnit}
          currencyField={currencyField}
          onCurrencyField={setCurrencyField}
        />
      )}
      <Button type="button" variant="outline" disabled={!totalField} onClick={addTotal}>
        Set total
      </Button>
    </div>
  );
}
