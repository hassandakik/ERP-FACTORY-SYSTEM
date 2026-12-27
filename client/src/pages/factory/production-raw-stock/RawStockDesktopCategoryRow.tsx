// Extracted from ./RawStockTable.tsx
import { formatMoney, formatNumber } from "@/lib/format";
import { TableCell, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { ChevronRight, ChevronDown, FlaskRound } from "lucide-react";
import { type RawStockRow } from "./RawStockTableHeader";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function RawStockDesktopCategoryRow({
  toggleCategory,
  cat,
  isExpanded,
  rows,
  catReceived,
  catUsed,
  catFree,
  catValue,
}: {
  toggleCategory: (cat: string) => void;
  cat: string;
  isExpanded: boolean;
  rows: RawStockRow[];
  catReceived: number;
  catUsed: number;
  catFree: number;
  catValue: number;
}) {
  const { tNode } = useModuleTranslation(factoryRawCatalog);
  return (
    <TableRow
      className="group/cat cursor-pointer select-none bg-slate-50/90 transition-colors hover:bg-blue-50 dark:bg-slate-800/35 dark:hover:bg-slate-800/70"
      onClick={() => toggleCategory(cat)}
    >
      <TableCell className="font-semibold py-3 flex items-center gap-2">
        <div className="flex items-center justify-center w-5 h-5 rounded-sm hover:bg-muted transition-colors">
          {isExpanded ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
          )}
        </div>
        <FlaskRound className="h-4 w-4 text-blue-600 dark:text-blue-400" />
        {cat}
        <Badge
          variant="outline"
          className="ms-2 h-5 rounded-full border-border/70 bg-background/70 px-2 text-[11px] font-medium"
        >
          {tNode("factory-raw.sources", { count: rows.length })}
        </Badge>
      </TableCell>
      <TableCell className="text-end font-mono text-sm py-3 text-muted-foreground">
        {formatNumber(catReceived)}
      </TableCell>
      <TableCell className="text-end font-mono text-sm py-3 text-muted-foreground">{formatNumber(catUsed)}</TableCell>
      <TableCell className="text-end font-mono text-sm py-3 font-semibold text-foreground">
        {formatNumber(catFree)}
      </TableCell>
      <TableCell className="text-end font-mono text-sm py-3 text-muted-foreground">
        {formatMoney(catValue, { currency: "USD" })}
      </TableCell>
      <TableCell className="py-3" />
    </TableRow>
  );
}
