import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SearchField } from "@/components/ui/search-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ComparisonRow } from "./factoryDocumentPriceComparison";
import {
  categoryKey,
  categoryLabel,
  defaultComparisonFilters,
  outcomeOptions,
  type ComparisonFilters,
  type SortKey,
} from "./factoryComparisonFilters";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog, factoryContainersText } from "@/i18n/catalog/factory-containers";

const sortOptions = [
  {
    key: "original",
    get label() {
      return factoryContainersText("factory-containers.documentOrder");
    },
  },
  {
    key: "articleCode",
    get label() {
      return factoryContainersText("factory-containers.articleCode2");
    },
  },
  {
    key: "name",
    get label() {
      return factoryContainersText("factory-containers.itemName");
    },
  },
  {
    key: "category",
    get label() {
      return factoryContainersText("factory-containers.category");
    },
  },
  {
    key: "status",
    get label() {
      return factoryContainersText("factory-containers.status");
    },
  },
  {
    key: "quantity",
    get label() {
      return factoryContainersText("factory-containers.quantity");
    },
  },
  {
    key: "documentUnit",
    get label() {
      return factoryContainersText("factory-containers.documentPrice");
    },
  },
  {
    key: "currentUnit",
    get label() {
      return factoryContainersText("factory-containers.sellingPrice");
    },
  },
  {
    key: "documentAmount",
    get label() {
      return factoryContainersText("factory-containers.documentValue");
    },
  },
  {
    key: "currentAmount",
    get label() {
      return factoryContainersText("factory-containers.sellingValue");
    },
  },
  {
    key: "difference",
    get label() {
      return factoryContainersText("factory-containers.gainShortfall");
    },
  },
  {
    key: "unitDifference",
    get label() {
      return factoryContainersText("factory-containers.differenceBale");
    },
  },
];

function FilterSelect({
  label,
  value,
  onChange,
  options,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly (readonly [string, string])[];
  disabled?: boolean;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(([key, name]) => (
            <SelectItem key={key} value={key}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function FilterMultiSelect({
  label,
  values,
  onChange,
  options,
  allLabel,
}: {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  options: readonly (readonly [string, string])[];
  allLabel: string;
}) {
  const selectedLabel =
    values.length === 0
      ? allLabel
      : values.length === 1
        ? (options.find(([key]) => key === values[0])?.[1] ?? values[0])
        : factoryContainersText("factory-containers.selected", { values: values.length });
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="w-full min-w-0 justify-between font-normal"
            aria-label={`${label}: ${selectedLabel}`}
          >
            <span className="truncate">{selectedLabel}</span>
            <ChevronDown className="h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-[var(--radix-dropdown-menu-trigger-width)]">
          <DropdownMenuCheckboxItem
            checked={values.length === 0}
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={() => onChange([])}
          >
            {allLabel}
          </DropdownMenuCheckboxItem>
          <DropdownMenuSeparator />
          {options.map(([key, name]) => (
            <DropdownMenuCheckboxItem
              key={key}
              checked={values.includes(key)}
              onSelect={(event) => event.preventDefault()}
              onCheckedChange={(checked) =>
                onChange(checked ? [...values, key] : values.filter((value) => value !== key))
              }
            >
              {name}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

interface FactoryComparisonFiltersProps {
  rows: readonly ComparisonRow[];
  visibleCount: number;
  filters: ComparisonFilters;
  onChange: (next: ComparisonFilters) => void;
  names: ReadonlyMap<string, string>;
}

export function FactoryComparisonFilters({
  rows,
  visibleCount,
  filters,
  onChange,
  names,
}: FactoryComparisonFiltersProps) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  const set = <K extends keyof ComparisonFilters>(key: K, value: ComparisonFilters[K]) =>
    onChange({ ...filters, [key]: value });
  const categories = [...new Set(rows.map(categoryKey))].sort((a, b) =>
    categoryLabel(a, names).localeCompare(categoryLabel(b, names))
  );
  const statuses = [...new Set(rows.map((row) => row.status))].sort();
  return (
    <section
      className="rounded-xl border bg-card p-3 sm:p-4 space-y-3"
      aria-label={t("factory-containers.comparisonFilters")}
    >
      <FiltersSection visibleCount={visibleCount} rows={rows} onChange={onChange} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <div className="min-w-0 space-y-1.5">
          <div className="text-xs font-medium text-muted-foreground">{t("factory-containers.search")}</div>
          <SearchField
            value={filters.search}
            onValueChange={(value) => set("search", value)}
            placeholder={t("factory-containers.itemArticleCategory")}
            aria-label={t("factory-containers.searchItemArticleCategory")}
          />
        </div>
        <FilterMultiSelect
          label={t("factory-containers.outcome")}
          values={filters.outcome}
          onChange={(v) => set("outcome", v)}
          allLabel={t("factory-containers.allOutcomes")}
          options={outcomeOptions().filter(([key]) => key !== "all")}
        />
        <FilterMultiSelect
          label={t("factory-containers.status")}
          values={filters.status}
          onChange={(v) => set("status", v)}
          allLabel={t("factory-containers.allStatuses2")}
          options={statuses.map((s) => [s, s] as const)}
        />
        <FilterMultiSelect
          label={t("factory-containers.category")}
          values={filters.category}
          onChange={(v) => set("category", v)}
          allLabel={t("factory-containers.allCategories")}
          options={categories.map((c) => [c, categoryLabel(c, names)] as const)}
        />
        <FilterSelect
          label={t("factory-containers.sortBy")}
          value={filters.sort}
          onChange={(v) => set("sort", v as SortKey)}
          options={sortOptions.map(({ key, label }) => [key, label] as const)}
        />
        <FilterSelect
          label={t("factory-containers.sortDirection")}
          value={filters.descending ? "desc" : "asc"}
          disabled={filters.sort === "original"}
          onChange={(v) => set("descending", v === "desc")}
          options={[
            ["asc", t("factory-containers.ascendingAZ")],
            ["desc", t("factory-containers.descendingZA")],
          ]}
        />
      </div>
    </section>
  );
}

function FiltersSection({
  visibleCount,
  rows,
  onChange,
}: {
  visibleCount: number;
  rows: readonly ComparisonRow[];
  onChange: (next: ComparisonFilters) => void;
}) {
  const { tNode, t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <SlidersHorizontal className="h-4 w-4 text-muted-foreground" aria-hidden="true" />{" "}
        {tNode("factory-containers.filters", {
          span: (
            <span className="font-normal text-muted-foreground">
              {tNode("factory-containers.ofLines", { visibleCount, count: rows.length })}
            </span>
          ),
        })}
      </div>
      <Button variant="ghost" size="sm" onClick={() => onChange(defaultComparisonFilters())}>
        {t("factory-containers.clearAllFilters")}
      </Button>
    </div>
  );
}
