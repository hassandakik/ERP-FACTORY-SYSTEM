import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChevronDown, Search, X } from "lucide-react";
import { useState } from "react";
import { activationProps } from "@/lib/keyboardActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitContainersCatalog } from "@/i18n/catalog/git-containers";

export interface MultiOption {
  label: string;
  value: string;
  dividerBefore?: boolean;
}

export function MultiFilterSelect({
  label,
  allLabel,
  options,
  selected,
  onChange,
  testId,
  searchable = false,
}: {
  label: string;
  allLabel: string;
  options: MultiOption[];
  selected: string[];
  onChange: (vals: string[]) => void;
  testId?: string;
  searchable?: boolean;
}) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  const [query, setQuery] = useState("");

  const toggle = (val: string) => {
    onChange(selected.includes(val) ? selected.filter((v) => v !== val) : [...selected, val]);
  };

  const visibleOptions =
    searchable && query.trim() ? options.filter((o) => o.label.toLowerCase().includes(query.toLowerCase())) : options;

  const triggerLabel =
    selected.length === 0
      ? allLabel
      : selected.length === 1
        ? (options.find((o) => o.value === selected[0])?.label ?? selected[0])
        : t("git-containers.countSelected", { count: selected.length });

  return (
    <Popover
      onOpenChange={(open) => {
        if (!open) setQuery("");
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-8 text-xs w-full justify-between font-normal px-2"
          aria-label={`${label}: ${triggerLabel}`}
          data-testid={testId}
        >
          <span className="truncate">{triggerLabel}</span>
          <ChevronDown className="h-3 w-3 shrink-0 ms-1 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label={label} className="w-56 p-1" align="start">
        {searchable && <FilterSearch label={label} query={query} setQuery={setQuery} />}
        <div className="max-h-56 overflow-y-auto">
          {visibleOptions.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-3">{t("git-containers.noResults")}</p>
          ) : (
            visibleOptions.map((opt) => (
              <div key={opt.value}>
                {opt.dividerBefore && <div className="border-t my-1" />}
                <div
                  className="flex items-center gap-2 px-2 py-1.5 rounded-xs cursor-pointer hover-elevate text-xs"
                  {...activationProps(() => toggle(opt.value), { role: null })}
                >
                  <Checkbox
                    aria-label={opt.label}
                    checked={selected.includes(opt.value)}
                    onClick={(event) => event.stopPropagation()}
                    onCheckedChange={() => toggle(opt.value)}
                    className="h-3 w-3 shrink-0"
                  />
                  <span className="truncate">{opt.label}</span>
                </div>
              </div>
            ))
          )}
        </div>
        {selected.length > 0 && (
          <div className="border-t mt-1 pt-1">
            <ClearButton onChange={onChange} />
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function ClearButton({ onChange }: { onChange: (vals: string[]) => void }) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  return (
    <Button variant="ghost" size="sm" className="h-6 w-full text-xs text-muted-foreground" onClick={() => onChange([])}>
      {t("git-containers.clear")}
    </Button>
  );
}

function FilterSearch({ label, query, setQuery }: { label: string; query: string; setQuery: (query: string) => void }) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  return (
    <div className="flex items-center gap-1 px-1 pb-1 border-b mb-1">
      <Search className="h-3 w-3 text-muted-foreground shrink-0" />
      <input
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("git-containers.search")}
        aria-label={label}
        className="flex-1 text-xs bg-transparent outline-hidden placeholder:text-muted-foreground py-1"
      />
      {query && (
        <button
          type="button"
          aria-label={t("git-containers.clearSearch")}
          onClick={() => setQuery("")}
          className="text-muted-foreground hover:text-foreground"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

/** The fixed choices, a divider, and then one choice per value. */
export const withDivider = (fixed: MultiOption[], values: string[]) => [
  ...fixed,
  ...values.map((value, index) => ({ label: value, value, dividerBefore: index === 0 })),
];
