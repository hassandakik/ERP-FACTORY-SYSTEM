import { formatNumber } from "@/lib/format";
import { supplierLabel } from "./stockOtwColumnHeaders";
import { TableCell, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { useStockOTWContentState } from "./useStockOTWContentState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockotwCatalog } from "@/i18n/catalog/stockotw";
import type { GroupedStockItem } from "@/lib/stockOtwWirePayload";

type ContentState = ReturnType<typeof useStockOTWContentState>;

export function OtwItemSummaryRow({
  item,
  index,
  isExpanded,
  onToggle,
  costFieldsAllowed,
  formatAmount,
}: {
  item: ContentState["filteredItems"][number];
  index: number;
  isExpanded: boolean;
  onToggle: () => void;
  costFieldsAllowed: boolean;
  formatAmount: ContentState["formatAmount"];
}) {
  const { t, tNode } = useModuleTranslation(stockotwCatalog);
  return (
    <TableRow
      data-testid={`row-item-${index}`}
      className="hover-elevate cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      tabIndex={0}
      aria-label={t("stockotw.containersFor", {
        value: isExpanded ? t("stockotw.collapse") : t("stockotw.expand"),
        stockItemName: item.stockItemName,
      })}
      onClick={() => onToggle()}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onToggle();
        }
      }}
    >
      <ExpandCell isExpanded={isExpanded} item={item} onToggle={onToggle} index={index} />
      <TableCell className="font-medium">{item.stockItemName}</TableCell>
      <TableCell>
        {item.gradeName && (
          <Badge variant="outline" data-testid={`grade-${index}`}>
            {item.gradeName}
          </Badge>
        )}
      </TableCell>
      <TableCell>
        {item.categoryName && (
          <Badge variant="secondary" data-testid={`category-${index}`}>
            {item.categoryName}
          </Badge>
        )}
      </TableCell>
      <TableCell className="text-end font-mono font-semibold">
        {formatNumber(item.totalQuantity, { maximumFractionDigits: 0 })}
      </TableCell>
      <TableCell className="text-end text-muted-foreground">
        {tNode("stockotw.containers", { count: Number(item.containerCount), containerCount: item.containerCount })}
      </TableCell>
      <TableCell className="text-sm text-muted-foreground">{supplierLabel(item)}</TableCell>
      {costFieldsAllowed && <TableCell className="text-end font-mono">{formatAmount(item.totalCost)}</TableCell>}
    </TableRow>
  );
}

function ExpandCell({
  isExpanded,
  item,
  onToggle,
  index,
}: {
  isExpanded: boolean;
  item: GroupedStockItem;
  onToggle: () => void;
  index: number;
}) {
  const { t } = useModuleTranslation(stockotwCatalog);
  return (
    <TableCell className="ps-4">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-expanded={isExpanded}
        aria-label={t("stockotw.containersFor", {
          value: isExpanded ? t("stockotw.collapse") : t("stockotw.expand"),
          stockItemName: item.stockItemName,
        })}
        onClick={(event) => {
          event.stopPropagation();
          onToggle();
        }}
        data-testid={`button-expand-${index}`}
      >
        {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />}
      </Button>
    </TableCell>
  );
}
