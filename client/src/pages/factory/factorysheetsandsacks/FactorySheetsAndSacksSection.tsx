// Extracted from ./FactorySheetsAndSacks.tsx to keep that module under the source-size cap.
import { ExportButton } from "@/components/export/ReportExportMenu";
import { queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Check, Columns3, RefreshCw } from "lucide-react";
import { TYPE_LABELS, TYPES } from "./utils";
import { OPTIONAL_COLUMNS, useFactorySheetsAndSacksState } from "./useFactorySheetsAndSacksState";
import { SearchField } from "@/components/ui/search-field";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

export function FactorySheetsAndSacksSection({
  columnVisible,
  exportStock,
  filtered,
  items,
  search,
  selectedVisibleCount,
  setHiddenColumns,
  setSearch,
  setTypeFilter,
  typeFilter,
}: Pick<
  ReturnType<typeof useFactorySheetsAndSacksState>,
  | "columnVisible"
  | "exportStock"
  | "filtered"
  | "items"
  | "search"
  | "selectedVisibleCount"
  | "setHiddenColumns"
  | "setSearch"
  | "setTypeFilter"
  | "typeFilter"
>) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/80 px-4 py-3 dark:border-slate-700/60 dark:bg-slate-900/40">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <SearchField
          placeholder={mt("factory-stock.searchByNameSize")}
          aria-label={mt("factory-stock.searchStock")}
          value={search}
          onValueChange={setSearch}
          wrapperClassName="w-56 sm:w-64"
          className="h-9 rounded-xl border-border bg-background"
        />
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger
            aria-label={mt("factory-stock.filterItemType")}
            className="h-9 w-36 rounded-xl border-border bg-background"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{mt("factory-stock.allTypes")}</SelectItem>
            {TYPES.map((t) => (
              <SelectItem key={t} value={t}>
                {TYPE_LABELS[t]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {(search || typeFilter !== "all") && (
          <span className="text-xs text-muted-foreground">
            {mtNode("factory-stock.showingOf", { count: filtered.length, count2: items.length })}
          </span>
        )}
        {selectedVisibleCount > 0 && (
          <span className="rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-medium text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
            {mtNode("factory-stock.selected4", { selectedVisibleCount })}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="h-9 gap-1.5 rounded-xl"
              aria-label={mt("factory-stock.chooseVisibleStockColumns")}
            >
              <Columns3 className="h-4 w-4" /> {mt("factory-stock.columns")}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-56 space-y-2 p-3">
            <p className="text-xs font-semibold text-muted-foreground">{mt("factory-stock.visibleColumnsSaved")}</p>
            <div className="flex items-center gap-2 rounded-md p-1.5 text-sm">
              <Check className="h-4 w-4 text-success-soft-foreground" /> {mt("factory-stock.name")}{" "}
              <span className="ms-auto text-[10px] text-muted-foreground">{mt("factory-stock.alwaysShown")}</span>
            </div>
            {OPTIONAL_COLUMNS.map((column) => (
              <label
                key={column.key}
                className="flex cursor-pointer items-center gap-2 rounded-md p-1.5 text-sm hover:bg-muted"
              >
                <Checkbox
                  checked={columnVisible(column.key)}
                  onCheckedChange={(checked) =>
                    setHiddenColumns((previous) =>
                      checked ? previous.filter((key) => key !== column.key) : [...new Set([...previous, column.key])]
                    )
                  }
                />
                {column.label}
              </label>
            ))}
            <Button size="sm" variant="ghost" className="w-full" onClick={() => setHiddenColumns([])}>
              {mt("factory-stock.showAllColumns")}
            </Button>
          </PopoverContent>
        </Popover>
        <ExportButton
          kind="csv"
          variant="outline"
          size="sm"
          className="h-9 gap-1.5 rounded-xl"
          onClick={exportStock}
          disabled={!filtered.length}
          title={selectedVisibleCount ? mt("factory-stock.exportSelectedRows") : mt("factory-stock.exportFilteredRows")}
        />
        <ExportButtonSection />
        <Button
          variant="outline"
          size="icon"
          className="h-9 w-9 rounded-xl"
          title={mt("factory-stock.refreshStock")}
          aria-label={mt("factory-stock.refreshStock")}
          onClick={voidAsync(() => queryClient.invalidateQueries({ queryKey: ["/api/factory/sheets-sacks"] }))}
        >
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

function ExportButtonSection() {
  return (
    <ExportButton
      kind="print"
      variant="outline"
      size="sm"
      className="h-9 gap-1.5 rounded-xl print:hidden"
      onClick={() => window.print()}
    />
  );
}
