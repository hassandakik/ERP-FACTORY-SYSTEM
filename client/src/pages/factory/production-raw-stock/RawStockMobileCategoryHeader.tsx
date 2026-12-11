// Extracted from ./RawStockTable.tsx
import { formatNumber } from "@/lib/formatNumber";
import { Badge } from "@/components/ui/badge";
import { ChevronRight, ChevronDown, FlaskRound } from "lucide-react";
import { type RawStockRow } from "./RawStockTableHeader";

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
  return (
    <button
      type="button"
      className="flex min-h-11 w-full items-center justify-between gap-3 bg-linear-to-r from-slate-50 to-card px-3 py-3 text-start dark:from-slate-800/65 dark:to-card"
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
        <div className="font-mono font-semibold text-foreground">{formatNumber(catFree)} kg</div>
        <div className="font-mono">${formatNumber(catValue)}</div>
      </div>
    </button>
  );
}
