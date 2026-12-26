// Extracted from ./StockInSalesReportComparison.tsx
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { type StockGroupOption } from "./useStockInSalesReportComparisonState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockInSalesReportCatalog } from "@/i18n/catalog/stock-in-sales-report";

export function GroupMultiSelect({
  groups,
  selectedIds,
  onChange,
  side,
}: {
  groups: StockGroupOption[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  side: "a" | "b";
}) {
  const { t } = useModuleTranslation(stockInSalesReportCatalog);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" className="w-full justify-between" data-testid={`button-comparison-groups-${side}`}>
          {selectedIds.length === 0
            ? t("stock-in-sales-report.allStockGroups")
            : t("stock-in-sales-report.groups", { count: selectedIds.length, count2: selectedIds.length })}
          <ChevronDown className="h-4 w-4 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-2" align="start" aria-label={t("stock-in-sales-report.allStockGroups")}>
        <div className="max-h-72 space-y-1 overflow-y-auto">
          <label className="flex w-full items-center gap-2 rounded-sm px-2 py-2 text-start text-sm hover:bg-muted">
            <Checkbox checked={selectedIds.length === 0} onCheckedChange={() => onChange([])} />
            <span className="font-medium">{t("stock-in-sales-report.allStockGroups")}</span>
          </label>
          <div className="border-t" />
          {groups.map((group) => {
            const id = String(group.id);
            const checked = selectedIds.includes(id);
            return (
              <label
                key={group.id}
                className="flex w-full items-center gap-2 rounded-sm px-2 py-2 text-start text-sm hover:bg-muted"
              >
                <Checkbox
                  checked={checked}
                  onCheckedChange={() =>
                    onChange(checked ? selectedIds.filter((value) => value !== id) : [...selectedIds, id])
                  }
                />
                <span>{group.name}</span>
              </label>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
