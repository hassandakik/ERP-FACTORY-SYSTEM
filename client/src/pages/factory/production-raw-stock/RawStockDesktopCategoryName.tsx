// Extracted from ./RawStockTable.tsx
import { Badge } from "@/components/ui/badge";
import { ChevronRight, ChevronDown, FlaskRound } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

/** The name cell of a category's own row: open or closed, its name and how many sources it holds. */
export function RawStockDesktopCategoryName({
  cat,
  isExpanded,
  sourceCount,
}: {
  cat: string;
  isExpanded: boolean;
  sourceCount: number;
}) {
  const { tNode } = useModuleTranslation(factoryRawCatalog);
  return (
    <div className="flex items-center gap-2">
      <div className="flex items-center justify-center w-5 h-5 rounded-sm hover:bg-muted transition-colors">
        {isExpanded ? (
          <ChevronDown className="h-3.5 w-3.5" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
        )}
      </div>
      <FlaskRound className="h-4 w-4 text-primary" />
      {cat}
      <Badge
        variant="outline"
        className="ms-2 h-5 rounded-full border-border/70 bg-background/70 px-2 text-[11px] font-medium"
      >
        {tNode("factory-raw.sources", { count: sourceCount })}
      </Badge>
    </div>
  );
}
