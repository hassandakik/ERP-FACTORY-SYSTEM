import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { useFixedProductionPlannerDialogState } from "./useFixedProductionPlannerDialogState";

type Translate = ReturnType<typeof useFixedProductionPlannerDialogState>["tr"];
const key = "factory.fixedPlanner.hiddenColumns.v1";
export function usePlannerColumns() {
  const [hidden, setHidden] = useState<string[]>(() => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
      return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string" && id !== "origin") : [];
    } catch { return []; }
  });
  function update(next: string[]) {
    setHidden(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* retain in memory */ }
  }
  return { hidden, update };
}
export function PlannerColumns({ tr, tons, state }: { tr: Translate; tons: number[]; state: ReturnType<typeof usePlannerColumns> }) {
  const [open, setOpen] = useState(false);
  const options = [
    { id: "inHand", label: tr("inHand") },
    { id: "otw", label: tr("otw") },
    { id: "total", label: tr("total") },
    ...tons.map(value => ({ id: `allocation-${value}`, label: tr("tonColumn", { tons: value }) })),
    { id: "withOtw", label: tr("withOtw").replace(/\s*\([^)]*\)$/, "") },
    { id: "withoutOtw", label: tr("withoutOtw").replace(/\s*\([^)]*\)$/, "") },
    { id: "containers", label: tr("containersToOrder") },
  ];
  return <div className="relative">
    <Button type="button" variant="outline" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>{tr("columns")}</Button>
    {open && <div className="absolute end-0 top-full z-50 mt-1 max-h-64 w-64 overflow-auto rounded-md border bg-popover p-3 text-popover-foreground shadow-lg">
      <Button type="button" variant="ghost" size="sm" onClick={() => state.update([])}>{tr("showAllColumns")}</Button>
      {options.map(option => <label key={option.id} className="flex cursor-pointer items-center gap-2 py-1 text-sm">
        <input type="checkbox" checked={!state.hidden.includes(option.id)} onChange={event => state.update(event.target.checked ? state.hidden.filter(id => id !== option.id) : [...state.hidden, option.id])} />
        {option.label}
      </label>)}
    </div>}
  </div>;
}
