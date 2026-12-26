import { monthShortName } from "@/lib/format/dates";
import { EtaDateRow } from "./EtaDateFilterRow";
import { useState, useMemo } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import type { EtaFilterValue } from "./gitContainerTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitContainersCatalog } from "@/i18n/catalog/git-containers";

type CheckState = "checked" | "unchecked" | "indeterminate";

function buildTree(dates: string[]): Record<string, Record<string, string[]>> {
  const tree: Record<string, Record<string, string[]>> = {};
  for (const d of dates) {
    const [y, m, day] = d.split("-");
    if (!tree[y]) tree[y] = {};
    if (!tree[y][m]) tree[y][m] = [];
    tree[y][m].push(day);
  }
  return tree;
}

function toRadix(s: CheckState): boolean | "indeterminate" {
  if (s === "checked") return true;
  if (s === "unchecked") return false;
  return "indeterminate";
}

interface EtaDateFilterProps {
  value: EtaFilterValue;
  onChange: (v: EtaFilterValue) => void;
  /** All unique ETA date strings ("YYYY-MM-DD") present in the full container list */
  allEtaDates: string[];
  /** True if any container in the list has a null/empty ETA */
  hasContainersWithNoEta: boolean;
  testId?: string;
}

/** Button showing the active ETA filter; opens its panel. */
function EtaFilterTrigger({
  value,
  label,
  testId,
}: {
  value: EtaFilterValue;
  label: string;
  testId: string | undefined;
}) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  return (
    <PopoverTrigger asChild>
      <Button
        variant="outline"
        size="sm"
        className={cn(
          "h-8 text-xs w-full justify-between font-normal px-2",
          value !== "ALL" && "border-primary/60 bg-primary/5"
        )}
        aria-label={t("git-containers.eta", { label: String(label) })}
        data-testid={testId ?? "select-filter-eta"}
      >
        <span className="truncate">{label}</span>
        <ChevronDown className="h-3 w-3 shrink-0 ms-1 opacity-50" />
      </Button>
    </PopoverTrigger>
  );
}

export function EtaDateFilter({ value, onChange, allEtaDates, hasContainersWithNoEta, testId }: EtaDateFilterProps) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  const [expandedYears, setExpandedYears] = useState<Set<string>>(new Set());
  const [expandedMonths, setExpandedMonths] = useState<Set<string>>(new Set());

  const tree = useMemo(() => buildTree(allEtaDates), [allEtaDates]);
  const years = useMemo(() => Object.keys(tree).sort(), [tree]);

  // Normalize selection to a working Set
  const selectedDates = useMemo(
    () => (value === "ALL" ? new Set(allEtaDates) : new Set(value.selectedDates)),
    [value, allEtaDates]
  );
  const includeNoEta = value === "ALL" ? true : value.includeNoEta;

  // Commit a new selection back to the parent
  function commit(next: Set<string>, noEta: boolean) {
    const arr = [...next];
    // Collapse back to "ALL" when everything is selected
    if (noEta && arr.length === allEtaDates.length) {
      onChange("ALL");
    } else {
      onChange({ selectedDates: arr, includeNoEta: noEta });
    }
  }

  // ── State checkers ──────────────────────────────────────────────────────────
  function daySelected(date: string) {
    return selectedDates.has(date);
  }

  function monthState(y: string, m: string): CheckState {
    const days = tree[y]?.[m] ?? [];
    const n = days.filter((d) => selectedDates.has(`${y}-${m}-${d}`)).length;
    if (n === 0) return "unchecked";
    if (n === days.length) return "checked";
    return "indeterminate";
  }

  function yearState(y: string): CheckState {
    const months = Object.keys(tree[y] ?? {});
    const states = months.map((m) => monthState(y, m));
    if (states.every((s) => s === "checked")) return "checked";
    if (states.every((s) => s === "unchecked")) return "unchecked";
    return "indeterminate";
  }

  function overallState(): CheckState {
    const datesAll = allEtaDates.length === 0 || allEtaDates.every((d) => selectedDates.has(d));
    const datesNone = allEtaDates.every((d) => !selectedDates.has(d));
    const noEtaFull = !hasContainersWithNoEta || includeNoEta;
    const noEtaNone = !hasContainersWithNoEta || !includeNoEta;
    if (datesAll && noEtaFull) return "checked";
    if (datesNone && noEtaNone) return "unchecked";
    return "indeterminate";
  }

  // ── Toggles ─────────────────────────────────────────────────────────────────
  function toggleAll() {
    if (overallState() === "checked") {
      onChange({ selectedDates: [], includeNoEta: false });
    } else {
      onChange("ALL");
    }
  }

  function toggleNoEta() {
    commit(selectedDates, !includeNoEta);
  }

  function toggleDay(date: string) {
    const next = new Set(selectedDates);
    if (next.has(date)) next.delete(date);
    else next.add(date);
    commit(next, includeNoEta);
  }

  function toggleMonth(y: string, m: string) {
    const next = new Set(selectedDates);
    const days = (tree[y]?.[m] ?? []).map((d) => `${y}-${m}-${d}`);
    if (monthState(y, m) === "checked") {
      days.forEach((d) => next.delete(d));
    } else {
      days.forEach((d) => next.add(d));
    }
    commit(next, includeNoEta);
  }

  function toggleYear(y: string) {
    const next = new Set(selectedDates);
    const allYearDates = Object.entries(tree[y] ?? {}).flatMap(([m, days]) => days.map((d) => `${y}-${m}-${d}`));
    if (yearState(y) === "checked") {
      allYearDates.forEach((d) => next.delete(d));
    } else {
      allYearDates.forEach((d) => next.add(d));
    }
    commit(next, includeNoEta);
  }

  // ── Expand/collapse helpers ──────────────────────────────────────────────────
  function toggleYearExpand(y: string) {
    const next = new Set(expandedYears);
    if (next.has(y)) next.delete(y);
    else next.add(y);
    setExpandedYears(next);
  }

  function toggleMonthExpand(key: string) {
    const next = new Set(expandedMonths);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setExpandedMonths(next);
  }

  // ── Trigger label ───────────────────────────────────────────────────────────
  const label = useMemo(() => {
    if (value === "ALL") return t("git-containers.all");
    const { selectedDates: sd, includeNoEta: noEta } = value;
    if (sd.length === 0 && !noEta) return t("git-containers.none");
    if (sd.length === 0 && noEta) return t("git-containers.noEta2");
    if (sd.length === 1 && !noEta) return sd[0];
    return noEta
      ? t("git-containers.datesAndNoEta", { count: sd.length })
      : t("git-containers.dates", { count: sd.length });
  }, [value, t]);

  return (
    <Popover>
      <EtaFilterTrigger value={value} label={label} testId={testId} />

      <PopoverContent aria-label="ETA" className="w-52 p-1" align="start" sideOffset={4}>
        {/* ── Select All ── */}
        <EtaDateRow checked={toRadix(overallState())} label={t("git-containers.selectAll")} onClick={toggleAll} />

        <div className="border-t my-1" />

        {/* ── No ETA ── */}
        {hasContainersWithNoEta && (
          <EtaDateRow checked={includeNoEta} label={t("git-containers.noEta")} onClick={toggleNoEta} />
        )}

        {/* ── Year / Month / Day tree ── */}
        <div className="max-h-64 overflow-y-auto">
          {years.map((year) => {
            const ys = yearState(year);
            const yExpanded = expandedYears.has(year);
            return (
              <div key={year}>
                <EtaDateRow
                  checked={toRadix(ys)}
                  label={year}
                  onClick={() => toggleYear(year)}
                  expandable
                  expanded={yExpanded}
                  onToggleExpand={() => toggleYearExpand(year)}
                  depth={0}
                />
                {yExpanded &&
                  Object.keys(tree[year])
                    .sort()
                    .map((month) => {
                      const ms = monthState(year, month);
                      const mKey = `${year}-${month}`;
                      const mExpanded = expandedMonths.has(mKey);
                      const monthName = monthShortName(parseInt(month));
                      return (
                        <div key={month}>
                          <EtaDateRow
                            checked={toRadix(ms)}
                            label={monthName}
                            onClick={() => toggleMonth(year, month)}
                            expandable
                            expanded={mExpanded}
                            onToggleExpand={() => toggleMonthExpand(mKey)}
                            depth={1}
                          />
                          {mExpanded &&
                            tree[year][month].map((day) => (
                              <EtaDateRow
                                key={day}
                                checked={daySelected(`${year}-${month}-${day}`)}
                                label={day}
                                onClick={() => toggleDay(`${year}-${month}-${day}`)}
                                depth={2}
                              />
                            ))}
                        </div>
                      );
                    })}
              </div>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
