import type { Dispatch, SetStateAction } from "react";
import type { MessageParamValue } from "@shared/i18n/messageFormat";
import type { ApplicationMessageKey } from "@/i18n/applicationTranslations";
import { MonthlyProductionMonthPicker } from "./MonthlyProductionMonthPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, ChevronDown } from "lucide-react";
import { SearchField } from "@/components/ui/search-field";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Checkbox } from "@/components/ui/checkbox";
import { useFactoryMonthlyProductionMatrixState } from "./useFactoryMonthlyProductionMatrixState";

function renderMonthlyProductionCategoryFilter(
  t: ReturnType<typeof useFactoryMonthlyProductionMatrixState>["t"],
  selectedCategories: string[]
) {
  return (
    <DropdownMenuTrigger asChild>
      <Button
        type="button"
        variant="outline"
        aria-label={t("monthlyProduction.categoryFilter")}
        data-testid="monthly-production-category-filter"
        className="h-9 w-full justify-between gap-2 sm:w-56"
      >
        <span className="truncate text-start">
          {selectedCategories.length === 0 ? t("monthlyProduction.allCategories") : selectedCategories.join(", ")}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-60" />
      </Button>
    </DropdownMenuTrigger>
  );
}

export function MonthlyProductionFilters({
  state,
}: {
  state: ReturnType<typeof useFactoryMonthlyProductionMatrixState>;
}) {
  const {
    mode,
    setMode,
    t,
    pickedMonth,
    setPickedMonth,
    addMonth,
    search,
    setSearch,
    selectedCategories,
    setSelectedCategories,
    categories,
    toggleCategory,
    pickedMonths,
    saving,
    draggingId,
    moveItemId,
    setPickedMonths,
    monthLabel,
    visibleProducts,
    months,
  } = state;
  return (
    <div className="rounded-xl border bg-card p-3 space-y-3">
      <div className="flex flex-wrap gap-2 items-center">
        <Button size="sm" variant={mode === "all" ? "default" : "outline"} onClick={() => setMode("all")}>
          {t("monthlyProduction.allMonths")}
        </Button>
        <Button size="sm" variant={mode === "selected" ? "default" : "outline"} onClick={() => setMode("selected")}>
          {t("monthlyProduction.selectedMonths")}
        </Button>
        <ChooseMonthSection t={t} pickedMonth={pickedMonth} setPickedMonth={setPickedMonth} />
        <Button size="sm" variant="outline" onClick={addMonth}>
          <Plus className="me-1 h-4 w-4" /> {t("monthlyProduction.addMonth")}
        </Button>
        <SearchItemsSection t={t} search={search} setSearch={setSearch} />
        <AllCategoriesSection
          t={t}
          selectedCategories={selectedCategories}
          setSelectedCategories={setSelectedCategories}
          categories={categories}
          toggleCategory={toggleCategory}
        />
      </div>
      <MonthlyProductionMonthPicker
        mode={mode}
        pickedMonths={pickedMonths}
        saving={saving}
        draggingId={draggingId}
        moveItemId={moveItemId}
        setPickedMonths={setPickedMonths}
        setMode={setMode}
        t={t}
        monthLabel={monthLabel}
      />
      <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {visibleProducts.length} {t("monthlyProduction.items")} · {months.length} {t("monthlyProduction.months")} ·{" "}
          {t("monthlyProduction.countsHint")}
        </span>
        <HighestSection t={t} />
      </div>
    </div>
  );
}

function AllCategoriesSection({
  t,
  selectedCategories,
  setSelectedCategories,
  categories,
  toggleCategory,
}: {
  t: (key: ApplicationMessageKey, params?: Readonly<Record<string, MessageParamValue>> | undefined) => string;
  selectedCategories: string[];
  setSelectedCategories: Dispatch<SetStateAction<string[]>>;
  categories: string[];
  toggleCategory: (value: string) => void;
}) {
  return (
    <DropdownMenu>
      {renderMonthlyProductionCategoryFilter(t, selectedCategories)}
      <DropdownMenuContent align="end" className="max-h-[min(60vh,400px)] w-64 overflow-y-auto">
        <DropdownMenuItem
          className="cursor-pointer gap-2"
          onSelect={(event) => {
            event.preventDefault();
            setSelectedCategories([]);
          }}
        >
          <Checkbox checked={selectedCategories.length === 0} className="pointer-events-none" />
          <span>{t("monthlyProduction.allCategories")}</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {categories.map((value) => (
          <DropdownMenuItem
            key={value}
            className="cursor-pointer gap-2"
            onSelect={(event) => {
              event.preventDefault();
              toggleCategory(value);
            }}
          >
            <Checkbox checked={selectedCategories.includes(value)} className="pointer-events-none" />
            <span className="truncate" title={value}>
              {value}
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function HighestSection({
  t,
}: {
  t: (key: ApplicationMessageKey, params?: Readonly<Record<string, MessageParamValue>> | undefined) => string;
}) {
  return (
    <span>
      {t("monthlyProduction.highest")} <b className="text-success-soft-foreground">{t("monthlyProduction.green")}</b> ·{" "}
      {t("monthlyProduction.lowest")} <b className="text-destructive-soft-foreground">{t("monthlyProduction.red")}</b> ·{" "}
      {t("monthlyProduction.dragHint")}
    </span>
  );
}

function ChooseMonthSection({
  t,
  pickedMonth,
  setPickedMonth,
}: {
  t: (key: ApplicationMessageKey, params?: Readonly<Record<string, MessageParamValue>> | undefined) => string;
  pickedMonth: string;
  setPickedMonth: Dispatch<SetStateAction<string>>;
}) {
  return (
    <Input
      aria-label={t("monthlyProduction.chooseMonth")}
      type="month"
      className="w-44"
      value={pickedMonth}
      onChange={(e) => setPickedMonth(e.target.value)}
    />
  );
}

function SearchItemsSection({
  t,
  search,
  setSearch,
}: {
  t: (key: ApplicationMessageKey, params?: Readonly<Record<string, MessageParamValue>> | undefined) => string;
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
}) {
  return (
    <SearchField
      aria-label={t("monthlyProduction.searchItems")}
      wrapperClassName="w-full sm:w-64 sm:ms-auto"
      placeholder={t("monthlyProduction.searchPlaceholder")}
      value={search}
      onValueChange={setSearch}
    />
  );
}
