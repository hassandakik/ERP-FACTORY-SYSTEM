// Extracted from ./RawStockTable.tsx
import { formatMoney, formatNumber } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { ChevronRight, ChevronDown, FlaskRound } from "lucide-react";
import { type RawStockRow } from "./RawStockTableHeader";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function RawStockMobileCategoryHeader({
  toggleCategory,
  cat,
  isExpanded,
  rows,
  catFree,
  catValue,
}: {
  toggleCategory: (cat: string) => void;
  cat: string;
  isExpanded: boolean;
  rows: RawStockRow[];
  catFree: number;
  catValue: number;
}) {
  const { tNode } = useModuleTranslation(factoryRawCatalog);
  return (
    <button
      type="button"
      className="flex min-h-11 w-full items-center justify-between gap-3 bg-slate-50 px-3 py-3 text-start dark:bg-slate-800/65 "
      onClick={() => toggleCategory(cat)}
      data-testid={`button-mobile-raw-stock-category-${cat}`}
    >
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-2">
          {isExpanded ? (
            <ChevronDown className="h-4 w-4 shrink-0" />
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0 rtl:-scale-x-100" />
          )}
          <FlaskRound className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
          <span className="truncate text-sm font-semibold">{cat}</span>
          <Badge variant="outline" className="h-5 shrink-0 px-1.5 text-[11px] font-normal">
            {rows.length}
          </Badge>
        </div>
      </div>
      <div className="shrink-0 text-end text-[11px] text-muted-foreground">
        <div className="font-mono font-semibold text-foreground">
          {tNode("factory-raw.kg13", { catFree: formatNumber(catFree) })}
        </div>
        <div className="font-mono">{formatMoney(catValue, { currency: "USD" })}</div>
      </div>
    </button>
  );
}
