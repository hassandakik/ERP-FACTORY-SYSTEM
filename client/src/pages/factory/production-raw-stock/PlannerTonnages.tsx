import { useState } from "react";
import { NumericInput } from "@/components/ui/numeric-input";
import { Button } from "@/components/ui/button";
import type { useFixedProductionPlannerDialogState } from "./useFixedProductionPlannerDialogState";

const presets = [5, 7.5, 10, 15, 17.5, 20];
const storageKey = "factory.fixedPlanner.customTons.v1";
type Translate = ReturnType<typeof useFixedProductionPlannerDialogState>["tr"];

function validTons(value: number) {
  return (
    Number.isFinite(value) &&
    value > 0 &&
    Number.isSafeInteger(Math.round(value * 1000)) &&
    Math.round(value * 1000) / 1000 === value
  );
}

function loadCustom(): number[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(saved) ? saved.filter((v) => validTons(v) && !presets.includes(v)) : [];
  } catch {
    return [];
  }
}

export function usePlannerTonnages() {
  const [custom, setCustom] = useState(loadCustom);
  const [selected, select] = useState(17.5);
  const [draft, setDraft] = useState("");
  const tons = [...new Set([...presets, ...custom])].sort((a, b) => a - b);
  const update = (values: number[]) => {
    setCustom(values);
    try {
      localStorage.setItem(storageKey, JSON.stringify(values));
    } catch {
      // Private browsing may only allow in-memory preferences.
    }
  };
  const add = () => {
    const value = Number(draft);
    if (!validTons(value)) return;
    if (!tons.includes(value)) update([...custom, value]);
    select(value);
    setDraft("");
  };
  const remove = () => {
    update(custom.filter((v) => v !== selected));
    select(17.5);
  };
  return { tons, selected, select, draft, setDraft, add, remove, isCustom: custom.includes(selected) };
}

export function PlannerTonnages({ tr, state }: { tr: Translate; state: ReturnType<typeof usePlannerTonnages> }) {
  const { tons, selected, select, draft, setDraft, add, remove, isCustom } = state;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <label htmlFor="fixed-production-coverage-column" className="font-medium">
        {tr("coverageFor")}
      </label>
      <select
        id="fixed-production-coverage-column"
        data-testid="fixed-production-coverage-column"
        className="rounded-md border bg-background px-3 py-2"
        value={selected}
        onChange={(event) => select(Number(event.target.value))}
      >
        {tons.map((value) => (
          <option key={value} value={value}>
            {tr("tonColumn", { tons: value })}
          </option>
        ))}
      </select>
      {isCustom && (
        <Button type="button" variant="outline" size="sm" onClick={remove}>
          {tr("removeCustom")}
        </Button>
      )}
      <NumericInput
        className="h-9 w-36"
        min="0.001"
        step="0.001"
        aria-label={tr("customTons")}
        placeholder={tr("customTons")}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            add();
          }
        }}
      />
      <Button type="button" size="sm" disabled={!validTons(Number(draft))} onClick={add}>
        {tr("addCustom")}
      </Button>
    </div>
  );
}
