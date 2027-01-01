// Extracted from ./StockInSalesReport.tsx to keep that module under the source-size cap.
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockInSalesReportCatalog } from "@/i18n/catalog/stock-in-sales-report";

const CHOSEN = {
  location: "stock-in-sales-report.locationsChosen",
  group: "stock-in-sales-report.groupsChosen",
  company: "stock-in-sales-report.companiesChosen",
} as const;

export function MultiSelectFilter<T extends { id: number | string; name: string }>({
  label,
  kind,
  items,
  selectedIds,
  onChange,
  testId,
}: {
  label: string;
  kind: keyof typeof CHOSEN;
  items: T[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  testId: string;
}) {
  const { t, tNode } = useModuleTranslation(stockInSalesReportCatalog);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5" data-testid={testId}>
          {selectedIds.length === 0
            ? t("stock-in-sales-report.all", { label })
            : t(CHOSEN[kind], { count: selectedIds.length })}
          <ChevronDown className="h-3 w-3" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-2" align="start" aria-label={label}>
        <div className="max-h-72 space-y-1 overflow-y-auto">
          <label className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 hover-elevate">
            <Checkbox
              checked={selectedIds.length === 0}
              onCheckedChange={() => onChange([])}
              className="h-4 w-4"
              data-testid={`${testId}-all`}
            />
            <span className="text-sm font-medium">{tNode("stock-in-sales-report.all", { label })}</span>
          </label>
          <div className="my-1 border-t" />
          {items.map((item) => {
            const id = String(item.id);
            const selected = selectedIds.includes(id);
            return (
              <label
                key={item.id}
                className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 hover-elevate"
              >
                <Checkbox
                  checked={selected}
                  onCheckedChange={() =>
                    onChange(selected ? selectedIds.filter((value) => value !== id) : [...selectedIds, id])
                  }
                  className="h-4 w-4"
                  data-testid={`${testId}-option-${item.id}`}
                />
                <span className="text-sm">{item.name}</span>
              </label>
            );
          })}
          {items.length === 0 && (
            <p className="px-2 py-3 text-xs text-muted-foreground">{t("stock-in-sales-report.noOptionsAvailable")}</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
