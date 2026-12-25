import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  headerOperatorsFor,
  parseHeaderCondition,
  type HeaderCondition,
  type HeaderKind,
  type HeaderOperator,
} from "@shared/columnHeaderConditions";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";

export type ColumnFilterConditionProps = {
  kind: HeaderKind;
  current?: HeaderCondition;
  strictComparisons?: boolean;
  save: (condition: HeaderCondition) => string | void;
};

const labels: Record<HeaderKind, Partial<Record<HeaderOperator, string>>> = {
  text: { contains: "Contains", equals: "Equals" },
  number: {
    equals: "Equals",
    gte: "At least",
    lte: "At most",
    gt: "Greater than",
    lt: "Less than",
    between: "Between (inclusive)",
  },
  date: {
    equals: "On",
    gte: "On or after",
    lte: "On or before",
    gt: "After",
    lt: "Before",
    between: "Between (inclusive)",
  },
};

export function ColumnFilterCondition({ kind, current, save, strictComparisons = false }: ColumnFilterConditionProps) {
  const { t } = useModuleTranslation(panelsCatalog);
  const operators = headerOperatorsFor(kind, strictComparisons);
  const [operator, setOperator] = useState(current?.operator ?? operators[0]);
  const [value, setValue] = useState(current?.value ?? "");
  const [end, setEnd] = useState(current?.end ?? "");
  const [error, setError] = useState("");
  const type = kind === "date" ? "date" : "text";
  return (
    <details open={current ? true : undefined} className="space-y-2 rounded border p-2">
      <summary className="cursor-pointer text-sm">{t("panels.filterCondition")}</summary>
      <select
        className="w-full rounded border bg-background p-1 text-sm"
        value={operator}
        aria-label={t("panels.conditionOperator")}
        onChange={(event) => setOperator(event.target.value as HeaderOperator)}
      >
        {operators.map((choice) => (
          <option key={choice} value={choice}>
            {labels[kind][choice]}
          </option>
        ))}
      </select>
      <Input
        type={type}
        inputMode={kind === "number" ? "decimal" : undefined}
        aria-label={t("panels.conditionValue")}
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      {operator === "between" && (
        <Input
          type={type}
          inputMode={kind === "number" ? "decimal" : undefined}
          aria-label={t("panels.conditionUpperValue")}
          value={end}
          onChange={(event) => setEnd(event.target.value)}
        />
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => {
          const parsed = parseHeaderCondition(
            kind,
            { operator, value, end: operator === "between" ? end : undefined },
            strictComparisons
          );
          if (!parsed) setError("Enter a valid value or range.");
          else setError(save(parsed) ?? "");
        }}
      >
        {t("panels.applyCondition")}
      </Button>
    </details>
  );
}
