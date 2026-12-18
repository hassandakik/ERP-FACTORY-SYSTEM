import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { useEffect, useState, type ReactNode } from "react";
import { useInfiniteQuery, type QueryKey } from "@tanstack/react-query";
import { ArrowDown, ArrowDownUp, ArrowUp, ChevronDown, Filter } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { updateHeaderSelectionValues, type HeaderSelection, type HeaderValue } from "@shared/columnHeaderFilters";

import { ColumnFilterCondition, type ColumnFilterConditionProps } from "./column-filter-condition";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export type ColumnFilterOptionsPage = { values: HeaderValue[]; nextOffset: number | null };

type ColumnFilterMenuProps = {
  label: string;
  selection?: HeaderSelection;
  condition?: ColumnFilterConditionProps;
  sort?: "asc" | "desc";
  onApply: (selection?: HeaderSelection) => string | void;
  onSort: (direction?: "asc" | "desc") => string | void;
  queryKey: QueryKey;
  loadOptions: (search: string, offset: number, signal: AbortSignal) => Promise<ColumnFilterOptionsPage>;
  testId?: string;
  trigger?: ReactNode;
  /** Use only when the table already provides a visible column heading. */
  iconOnly?: boolean;
};

const isChecked = (selection: HeaderSelection, value: HeaderValue) =>
  selection.mode === "include" ? selection.values.includes(value) : !selection.values.includes(value);

/** The trigger's state for its accessible name, e.g. "(filtered) (sorted ascending)". */
function triggerState(active: boolean, sort?: "asc" | "desc"): string {
  const parts = active ? ["(filtered)"] : [];
  if (sort) parts.push(`(sorted ${sort === "asc" ? "ascending" : "descending"})`);
  return parts.join(" ");
}

function ColumnMenuTrigger({
  label,
  trigger,
  iconOnly,
  sort,
  testId,
  active,
}: Pick<ColumnFilterMenuProps, "label" | "trigger" | "iconOnly" | "sort" | "testId"> & { active: boolean }) {
  const Icon = active ? Filter : sort === "asc" ? ArrowUp : sort === "desc" ? ArrowDown : ChevronDown;
  return (
    <PopoverTrigger asChild>
      <Button
        type="button"
        variant={active || sort ? "secondary" : "ghost"}
        size="sm"
        data-testid={testId}
        className={iconOnly ? "h-8 w-8 shrink-0 p-0" : "h-8 gap-1 px-2"}
        aria-label={iconOnly ? `Filter ${label} ${triggerState(active, sort)}`.trim() : undefined}
      >
        {!iconOnly && (
          <>
            <span className="sr-only">{uiLabel("filter")}</span> {trigger ?? label}
            {(active || sort) && " "}
            <span className="sr-only">{triggerState(active, sort)}</span>
          </>
        )}
        <Icon size={15} aria-hidden="true" />
      </Button>
    </PopoverTrigger>
  );
}

const SORT_LABELS = {
  number: ["Smallest first", "Largest first"],
  date: ["Oldest first", "Newest first"],
  text: ["A to Z", "Z to A"],
} as const;

/** Ascending / descending toggles, labelled for the column's kind, and Clear sort. */
function SortControls({
  label,
  kind,
  sort,
  onSort,
}: {
  label: string;
  kind?: string;
  sort?: "asc" | "desc";
  onSort: (direction?: "asc" | "desc") => void;
}) {
  const [ascending, descending] = SORT_LABELS[kind === "number" || kind === "date" ? kind : "text"];
  return (
    <>
      <ToggleGroup aria-label={`Sort ${label}`}>
        <ToggleGroupItem pressed={sort === "asc"} onClick={() => onSort("asc")}>
          <ArrowDownUp size={14} aria-hidden="true" /> {ascending}
        </ToggleGroupItem>
        <ToggleGroupItem pressed={sort === "desc"} onClick={() => onSort("desc")}>
          {descending}
        </ToggleGroupItem>
      </ToggleGroup>
      {sort && (
        <Button type="button" size="sm" variant="ghost" onClick={() => onSort()}>
          Clear sort
        </Button>
      )}
    </>
  );
}

/** Select / deselect the values matching the search; "loaded" while more pages remain. */
function MatchControls({
  disabled,
  partial,
  select,
}: {
  disabled: boolean;
  partial: boolean;
  select: (include: boolean) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1">
      <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => select(true)}>
        {partial ? "Select loaded matches" : "Select matching values"}
      </Button>
      <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => select(false)}>
        {partial ? "Deselect loaded matches" : "Deselect matching values"}
      </Button>
    </div>
  );
}

export function ColumnFilterMenu({
  label,
  selection,
  condition,
  sort,
  onApply,
  onSort,
  queryKey,
  loadOptions,
  testId,
  trigger,
  iconOnly = false,
}: ColumnFilterMenuProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [draft, setDraft] = useState<HeaderSelection>({ mode: "exclude", values: [] });
  const [message, setMessage] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(timer);
  }, [search]);
  const options = useInfiniteQuery({
    queryKey: [...queryKey, debouncedSearch],
    queryFn: ({ pageParam, signal }) => loadOptions(debouncedSearch, pageParam, signal),
    enabled: open,
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
  });
  const values = [...new Set(options.data?.pages.flatMap((page) => page.values) ?? [])];
  const canSelectMatches =
    Boolean(search.trim()) &&
    search === debouncedSearch &&
    !options.isFetching &&
    !options.isError &&
    values.length > 0;
  const active = !!(selection || condition?.current);
  function commit(result: string | void) {
    if (result) setMessage(result);
    else setOpen(false);
  }

  function toggle(value: HeaderValue) {
    setDraft((old) => ({
      mode: old.mode,
      values: old.values.includes(value) ? old.values.filter((v) => v !== value) : [...old.values, value],
    }));
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setSearch("");
          setDebouncedSearch("");
          setDraft(selection ?? { mode: "exclude", values: [] });
          setMessage("");
        }
        setOpen(next);
      }}
    >
      <ColumnMenuTrigger {...{ label, trigger, iconOnly, sort, testId, active }} />
      <PopoverContent
        align="start"
        aria-label={`${label} column filter`}
        className="w-72 max-w-[calc(100vw-1rem)] space-y-2"
      >
        <div className="flex flex-wrap items-center gap-1">
          <SortControls
            label={label}
            kind={condition?.kind}
            sort={sort}
            onSort={(direction) => commit(onSort(direction))}
          />
        </div>
        {open && condition && (
          <ColumnFilterCondition
            {...condition}
            save={(rule) => {
              const error = condition.save(rule);
              if (!error) setOpen(false);
              return error;
            }}
          />
        )}
        <Input
          aria-label={`Search ${label} values`}
          placeholder="Search values…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="flex gap-1">
          <Button type="button" variant="ghost" size="sm" onClick={() => setDraft({ mode: "exclude", values: [] })}>
            Select all
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setDraft({ mode: "include", values: [] })}>
            Deselect all
          </Button>
        </div>
        {search.trim() && (
          <MatchControls
            disabled={!canSelectMatches}
            partial={Boolean(options.hasNextPage)}
            select={(include) => setDraft((old) => updateHeaderSelectionValues(old, values, include))}
          />
        )}
        <div
          className="max-h-52 overflow-auto rounded border p-1"
          aria-label={`${label} values`}
          aria-busy={options.isPending || options.isFetchingNextPage}
        >
          {options.isPending && (
            <p role="status" className="p-2 text-sm">
              Loading values…
            </p>
          )}
          {options.isError && (
            <Button type="button" variant="ghost" size="sm" onClick={() => void options.refetch()}>
              Could not load values. Retry
            </Button>
          )}
          {!options.isPending && !options.isError && values.length === 0 && (
            <p className="p-2 text-sm">No values found</p>
          )}
          {values.map((value) => (
            <label
              key={value === null ? "null" : "v:" + value}
              className="flex cursor-pointer items-start gap-2 break-words p-1 text-sm"
            >
              <input
                type="checkbox"
                className="mt-1 shrink-0"
                checked={isChecked(draft, value)}
                onChange={() => toggle(value)}
              />
              <span className="min-w-0">{value ?? "(Blanks)"}</span>
            </label>
          ))}
          {options.hasNextPage && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void options.fetchNextPage()}
              disabled={options.isFetchingNextPage}
            >
              {options.isFetchingNextPage ? "Loading…" : "Load more values"}
            </Button>
          )}
        </div>
        {message && (
          <p role="alert" className="text-sm text-destructive">
            {message}
          </p>
        )}
        <div className="flex justify-between gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => commit(onApply())}>
            {uiLabel("clearFilter")}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => commit(onApply(draft.mode === "exclude" && !draft.values.length ? undefined : draft))}
          >
            Apply
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
