import type { Dispatch, SetStateAction } from "react";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { useState, type ReactNode } from "react";
import { useDebouncedState } from "@/hooks/use-debounce";
import { useInfiniteQuery, type QueryKey } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ChevronDown, Filter } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { updateHeaderSelectionValues, type HeaderSelection, type HeaderValue } from "@shared/columnHeaderFilters";

import { ColumnFilterCondition, type ColumnFilterConditionProps } from "./column-filter-condition";
import { SortControls } from "./column-sort-controls";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog, panelsText } from "@/i18n/catalog/panels";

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
  const parts = active ? [panelsText("panels.columnFiltered")] : [];
  if (sort) parts.push(panelsText(sort === "asc" ? "panels.columnSortedAscending" : "panels.columnSortedDescending"));
  return parts.join(" ");
}

/** A trigger that is filtering or sorting looks pressed, and phones show a dot for it while folded. */
function triggerProps(applied: boolean) {
  return applied
    ? { variant: "secondary" as const, "data-column-filtered": "" }
    : { variant: "ghost" as const, "data-column-filtered": undefined };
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
        {...triggerProps(active || Boolean(sort))}
        size="sm"
        data-testid={testId}
        className={iconOnly ? "h-8 w-8 shrink-0 p-0" : "h-8 gap-1 px-2"}
        aria-label={
          iconOnly
            ? panelsText("panels.columnFilterLabel", { label, state: triggerState(active, sort) }).trim()
            : undefined
        }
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
  const { t } = useModuleTranslation(panelsCatalog);
  return (
    <div className="flex flex-wrap gap-1">
      <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => select(true)}>
        {partial ? t("panels.selectLoadedMatches") : t("panels.selectMatchingValues")}
      </Button>
      <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => select(false)}>
        {partial ? t("panels.deselectLoaded") : t("panels.deselectMatching")}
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
  const { t } = useModuleTranslation(panelsCatalog);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useDebouncedState(search, 250);
  const [draft, setDraft] = useState<HeaderSelection>({ mode: "exclude", values: [] });
  const [message, setMessage] = useState("");
  const options = useInfiniteQuery({
    queryKey: [...queryKey, debouncedSearch],
    queryFn: ({ pageParam, signal }) => loadOptions(debouncedSearch, pageParam, signal),
    enabled: open,
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
  });
  const values = [...new Set(options.data?.pages.flatMap((page) => page.values) ?? [])];
  const resolveFilterControls = () => {
    const canSelectMatches =
      Boolean(search.trim()) &&
      search === debouncedSearch &&
      !options.isFetching &&
      !options.isError &&
      values.length > 0;
    const active = !!(selection || condition?.current);
    return { active, canSelectMatches };
  };
  const { active, canSelectMatches } = resolveFilterControls();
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
        aria-label={t("panels.columnFilter", { label: String(label) })}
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
        {openCondition(open, condition, setOpen)}
        <Input
          aria-label={t("panels.searchValues", { label: String(label) })}
          placeholder={t("panels.searchValuesLabel")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <SelectAllSection setDraft={setDraft} />
        {search.trim() && (
          <MatchControls
            disabled={!canSelectMatches}
            partial={Boolean(options.hasNextPage)}
            select={(include) => setDraft((old) => updateHeaderSelectionValues(old, values, include))}
          />
        )}
        <div
          className="max-h-52 overflow-auto rounded border p-1"
          aria-label={t("panels.values", { label: String(label) })}
          aria-busy={options.isPending || options.isFetchingNextPage}
        >
          {options.isPending && (
            <p role="status" className="p-2 text-sm">
              {t("panels.loadingValues")}
            </p>
          )}
          {options.isError && (
            <Button type="button" variant="ghost" size="sm" onClick={() => void options.refetch()}>
              {t("panels.couldNotLoadValues")}
            </Button>
          )}
          {!options.isPending && !options.isError && values.length === 0 && (
            <p className="p-2 text-sm">{t("panels.noValuesFound")}</p>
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
              <span className="min-w-0">{value ?? t("panels.blanks")}</span>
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
              {options.isFetchingNextPage ? t("panels.loading") : t("panels.loadMoreValues")}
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
            {t("panels.apply")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function SelectAllSection({ setDraft }: { setDraft: Dispatch<SetStateAction<HeaderSelection>> }) {
  const { t } = useModuleTranslation(panelsCatalog);
  return (
    <div className="flex gap-1">
      <Button type="button" variant="ghost" size="sm" onClick={() => setDraft({ mode: "exclude", values: [] })}>
        {t("panels.selectAll")}
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => setDraft({ mode: "include", values: [] })}>
        {t("panels.deselectAll")}
      </Button>
    </div>
  );
}

function openCondition(
  open: boolean,
  condition: ColumnFilterConditionProps | undefined,
  setOpen: React.Dispatch<React.SetStateAction<boolean>>
) {
  return (
    open &&
    condition && (
      <ColumnFilterCondition
        {...condition}
        save={(rule) => {
          const error = condition.save(rule);
          if (!error) setOpen(false);
          return error;
        }}
      />
    )
  );
}
