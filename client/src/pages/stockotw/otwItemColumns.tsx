import { ChevronDown, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { DataTableColumn } from "@/components/ui/data-table";
import { StockotwMessage, stockotwText } from "@/i18n/catalog/stockotw";
import { formatQuantity, formatCount } from "@/lib/format";
import type { GroupedStockItem } from "@/lib/stockOtwWirePayload";
import { stockOtwColumns, supplierLabel } from "./stockOtwColumnHeaders";
import type { useStockOTWContentState } from "./useStockOTWContentState";

type ContentState = ReturnType<typeof useStockOTWContentState>;
type ItemField = ReturnType<typeof stockOtwColumns>["fields"][number];

export const expandLabel = (item: GroupedStockItem, isExpanded: boolean) =>
  stockotwText("stockotw.containersFor", {
    value: isExpanded ? stockotwText("stockotw.collapse") : stockotwText("stockotw.expand"),
    stockItemName: item.stockItemName,
  });

function ExpandButton({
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
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-expanded={isExpanded}
      aria-label={expandLabel(item, isExpanded)}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      data-testid={`button-expand-${index}`}
    >
      {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />}
    </Button>
  );
}

type ItemColumn = Omit<DataTableColumn<GroupedStockItem>, "id" | "header">;

type ItemTotals = Pick<ContentState, "displayTotal" | "formatAmount" | "totalQuantity" | "uniqueItemCount">;

/** What each item column shows, with its total. */
function itemLooks({ displayTotal, formatAmount, totalQuantity, uniqueItemCount }: ItemTotals) {
  const looks: Record<ItemField, ItemColumn> = {
    item: {
      className: "font-medium",
      cell: (item) => item.stockItemName,
      footer: <StockotwMessage k="stockotw.totalItems3" params={{ uniqueItemCount }} />,
    },
    grade: {
      cell: (item, index) => {
        if (!item.gradeName) return null;
        return (
          <Badge variant="outline" data-testid={`grade-${index}`}>
            {item.gradeName}
          </Badge>
        );
      },
    },
    category: {
      cell: (item, index) => {
        if (!item.categoryName) return null;
        return (
          <Badge variant="secondary" data-testid={`category-${index}`}>
            {item.categoryName}
          </Badge>
        );
      },
    },
    qty: {
      align: "end",
      className: "font-mono font-semibold",
      cell: (item) => formatQuantity(item.totalQuantity, 0),
      footer: <span data-testid="text-summary-quantity">{formatCount(totalQuantity)}</span>,
      footerClassName: "font-mono",
    },
    containers: {
      align: "end",
      className: "text-muted-foreground",
      cell: (item) =>
        stockotwText("stockotw.containers", {
          count: Number(item.containerCount),
          containerCount: item.containerCount,
        }),
    },
    supplier: { className: "text-sm text-muted-foreground", cell: supplierLabel },
    cost: {
      align: "end",
      className: "font-mono",
      cell: (item) => formatAmount(item.totalCost),
      footer: <span data-testid="text-summary-value">{formatAmount(displayTotal)}</span>,
      footerClassName: "font-mono",
    },
  };
  return looks;
}

/** The items on the way, their totals, and the costs only when the viewer may see them. */
export function otwItemColumns({
  costFieldsAllowed,
  displayTotal,
  formatAmount,
  isExpanded,
  onToggle,
  renderFilter,
  totalQuantity,
  uniqueItemCount,
}: ItemTotals & {
  costFieldsAllowed: boolean;
  isExpanded: (item: GroupedStockItem) => boolean;
  onToggle: (item: GroupedStockItem) => void;
  renderFilter?: ContentState["columnRules"]["render"];
}): DataTableColumn<GroupedStockItem>[] {
  const { fields, labels } = stockOtwColumns(costFieldsAllowed);
  const looks = itemLooks({ displayTotal, formatAmount, totalQuantity, uniqueItemCount });
  return [
    {
      id: "expand",
      header: "",
      label: stockotwText("stockotw.details"),
      headerClassName: "w-10 ps-4",
      className: "ps-4",
      cell: (item, index) => (
        <ExpandButton item={item} index={index} isExpanded={isExpanded(item)} onToggle={() => onToggle(item)} />
      ),
    },
    ...fields.map((field) => ({
      id: field,
      header: labels[field],
      headerMenu: renderFilter?.(field, "desktop"),
      ...looks[field],
    })),
  ];
}
