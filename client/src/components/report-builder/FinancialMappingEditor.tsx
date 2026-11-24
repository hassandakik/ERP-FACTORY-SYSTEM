import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  FINANCIAL_FIELDS,
  FINANCIAL_LABELS,
  financialConfigSchema,
  type FinancialConfig,
  type FinancialField,
} from "@shared/reportBuilder/financialAnalysis";
import type { TemplateDefinition, TemplateFinancial } from "@shared/reportBuilder/templateDefinition";
import { newEditorKey } from "./editorModel";
const defaults: FinancialConfig["columns"] = [
  { field: "label", header: "Account / group" },
  { field: "companyId", header: "Company ID" },
  { field: "rowType", header: "Row type" },
  { field: "currency", header: "Currency" },
  { field: "sign", header: "Sign convention" },
  { field: "closing", header: "Closing balance" },
];
interface Props {
  definition: TemplateDefinition;
  section?: TemplateFinancial;
  disabled: boolean;
  onApply: (config: FinancialConfig) => boolean;
}
export function FinancialMappingEditor({ definition, section, disabled, onApply }: Props) {
  const [groups, setGroups] = useState<FinancialConfig["groups"]>(section?.financial.groups ?? []);
  const [columns, setColumns] = useState<FinancialConfig["columns"]>(section?.financial.columns ?? defaults);
  const [presentation, setPresentation] = useState<FinancialConfig["presentation"]>(
    section?.financial.presentation ?? "both"
  );
  const [grandTotal, setGrandTotal] = useState(section?.financial.grandTotal ?? false);
  const [assumed, setAssumed] = useState(section?.financial.allowAssumedOpeningSide ?? false);
  const [elimination, setElimination] = useState(section?.financial.elimination?.bindingKey ?? "");
  const [binding, setBinding] = useState(""),
    [label, setLabel] = useState(""),
    [sign, setSign] = useState<"debit-positive" | "credit-positive">("debit-positive");
  const [error, setError] = useState("");
  const balances = definition.bindings.filter((b) => b.source === "account-balances");
  function toggle(field: FinancialField) {
    if (field === "label") return;
    setColumns(
      columns.some((c) => c.field === field)
        ? columns.filter((c) => c.field !== field)
        : [
            ...columns,
            {
              field,
              header: field in FINANCIAL_LABELS ? FINANCIAL_LABELS[field as keyof typeof FINANCIAL_LABELS] : field,
            },
          ]
    );
  }
  function apply() {
    try {
      const config = financialConfigSchema.parse({
        groups,
        columns,
        presentation,
        grandTotal,
        allowAssumedOpeningSide: assumed,
        ...(elimination ? { elimination: { mode: "matched-full-account-pairs", bindingKey: elimination } } : {}),
      });
      if (onApply(config)) setError("");
    } catch {
      setError("Invalid groups, columns, sign convention or consolidation configuration.");
    }
  }
  return (
    <fieldset disabled={disabled} className="space-y-3 rounded border p-3">
      <legend className="px-1 font-medium">Financial analysis mapping</legend>
      <p className="text-xs text-muted-foreground">
        Select explicit account-balance bindings. The server reconciles accounts, rejects overlap and validates any
        selected intercompany pairs.
      </p>
      {groups.map((g) => (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm" key={g.key}>
          <span>
            {g.label} · {g.bindingKey} · {g.sign}
          </span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setGroups(groups.filter((v) => v.key !== g.key))}
          >
            Remove
          </Button>
        </div>
      ))}
      <select
        aria-label="Account group binding"
        className="w-full rounded border bg-background p-2"
        value={binding}
        onChange={(e) => setBinding(e.target.value)}
      >
        <option value="">Select account balance binding</option>
        {balances.map((b) => (
          <option key={b.key}>{b.key}</option>
        ))}
      </select>
      <Input
        aria-label="Analysis group label"
        maxLength={200}
        value={label}
        onChange={(e) => setLabel(e.target.value)}
      />
      <select
        aria-label="Balance sign"
        className="w-full rounded border bg-background p-2"
        value={sign}
        onChange={(e) => setSign(e.target.value === "credit-positive" ? "credit-positive" : "debit-positive")}
      >
        <option value="debit-positive">Debit positive</option>
        <option value="credit-positive">Credit positive</option>
      </select>
      <Button
        type="button"
        variant="outline"
        disabled={
          !balances.some((b) => b.key === binding) || !label.trim() || groups.some((g) => g.bindingKey === binding)
        }
        onClick={() => {
          setGroups([
            ...groups,
            {
              key: newEditorKey(
                "group",
                groups.map((g) => g.key)
              ),
              label: label.trim(),
              bindingKey: binding,
              sign,
            },
          ]);
          setLabel("");
          setBinding("");
        }}
      >
        Add group
      </Button>
      <label className="block">
        Presentation
        <select
          className="block w-full rounded border bg-background p-2"
          value={presentation}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "combined" || v === "detailed" || v === "both" || v === "by-company") setPresentation(v);
          }}
        >
          <option value="combined">Combined</option>
          <option value="detailed">Detailed</option>
          <option value="both">Combined + detail</option>
          <option value="by-company">By company</option>
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2 text-sm">
        {FINANCIAL_FIELDS.map((f) => (
          <label key={f}>
            <input
              type="checkbox"
              disabled={f === "label"}
              checked={columns.some((c) => c.field === f)}
              onChange={() => toggle(f)}
            />{" "}
            {f}
          </label>
        ))}
      </div>
      <label className="block">
        <input
          type="checkbox"
          checked={grandTotal}
          onChange={(e) => {
            setGrandTotal(e.target.checked);
            if (!e.target.checked) setElimination("");
          }}
        />{" "}
        Grand total
      </label>
      <label className="block">
        <input type="checkbox" checked={assumed} onChange={(e) => setAssumed(e.target.checked)} /> Explicitly allow
        assumed opening sides
      </label>
      {grandTotal && (
        <label className="block">
          Elimination binding
          <select
            className="block w-full rounded border bg-background p-2"
            value={elimination}
            onChange={(e) => setElimination(e.target.value)}
          >
            <option value="">No elimination</option>
            {definition.bindings
              .filter((b) => b.source === "intercompany-links")
              .map((b) => (
                <option key={b.key}>{b.key}</option>
              ))}
          </select>
        </label>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <Button type="button" disabled={!groups.length} onClick={apply}>
        Apply financial mapping
      </Button>
    </fieldset>
  );
}
