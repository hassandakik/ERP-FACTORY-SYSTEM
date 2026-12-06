// Extracted from ./InventoryTable.tsx
import { Home, Package, Snowflake, Sun, TrendingUp, TrendingDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { activationProps } from "@/lib/keyboardActivation";
import type { InventoryItem } from "./locationInventoryTypes";
import { readLocationQuantity } from "./locationItemHeaders";

function inventoryRowClassName(isSelected: boolean, isNegative: boolean) {
  if (isSelected) {
    return isNegative
      ? "bg-rose-100 ring-1 ring-inset ring-rose-400/50 dark:bg-rose-950/50"
      : "bg-violet-100/90 ring-1 ring-inset ring-violet-400/50 dark:bg-violet-500/20";
  }
  return isNegative
    ? "bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/25 dark:hover:bg-rose-900/30"
    : "even:bg-violet-50/40 hover:bg-violet-100/70 dark:even:bg-violet-400/[0.035] dark:hover:bg-violet-400/10";
}

function rowQuantities(item: InventoryItem, exactQuantity: boolean) {
  if (!exactQuantity) return { exactQty: undefined, closingQty: parseFloat(item.quantity || "0") };
  const exactQty = readLocationQuantity(item);
  return { exactQty, closingQty: exactQty ?? 0 };
}

function InventoryItemLinkCell({
  item,
  stockQueryEnabled,
  navigate,
}: {
  item: InventoryItem;
  stockQueryEnabled: boolean;
  navigate: (path: string) => void;
}) {
  const historyPath = `/locations/${item.locationId}/stock-items/${item.stockItemId}/history`;
  const itemPath = stockQueryEnabled ? `/stock-query/${item.stockItemId}` : historyPath;
  return (
    <td className="px-3 font-medium min-w-0">
      <a
        href={itemPath}
        target={stockQueryEnabled ? "_blank" : undefined}
        rel={stockQueryEnabled ? "noopener noreferrer" : undefined}
        onClick={(e) => {
          e.stopPropagation();
          if (!stockQueryEnabled) {
            e.preventDefault();
            navigate(historyPath);
          }
        }}
        className="text-left text-primary hover:underline cursor-pointer w-full min-w-0"
        data-testid={`link-item-desktop-${item.stockItemId}`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-violet-200/60 bg-violet-500/10 text-violet-700 dark:border-violet-400/20 dark:bg-violet-400/15 dark:text-violet-200">
            <Package className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="truncate font-semibold text-foreground hover:text-violet-700 dark:hover:text-violet-300">
            {item.stockItemName}
          </span>
          {/* The code is a column on desktop search; phone cards show it under the name. */}
          <span className="hidden font-mono text-xs font-normal text-muted-foreground in-data-[mobile-cards=true]:inline">
            {item.stockItemCode}
          </span>
          {item.stockItemActive === false && (
            <Badge variant="outline" className="text-xs shrink-0">
              Inactive
            </Badge>
          )}
        </span>
      </a>
    </td>
  );
}

function InventoryCategoryCell({ categoryName }: { categoryName?: string | null }) {
  if (!categoryName) {
    return (
      <td className="px-3">
        <span className="text-muted-foreground text-xs">—</span>
      </td>
    );
  }
  const category = categoryName.toLowerCase();
  const isWinter = category.includes("winter");
  const isSummer = category.includes("summer");
  return (
    <td className="px-3">
      <Badge
        variant="secondary"
        className={
          isWinter
            ? "inline-flex gap-1 rounded-lg border border-violet-200 bg-violet-100/90 px-2 py-1 text-[11px] font-medium text-violet-800 dark:border-violet-400/25 dark:bg-violet-500/20 dark:text-violet-200"
            : isSummer
              ? "inline-flex gap-1 rounded-lg border border-amber-200 bg-amber-100/90 px-2 py-1 text-[11px] font-medium text-amber-800 dark:border-amber-400/25 dark:bg-amber-500/20 dark:text-amber-200"
              : "inline-flex gap-1 rounded-lg border border-blue-200 bg-blue-100/90 px-2 py-1 text-[11px] font-medium text-blue-800 dark:border-blue-400/25 dark:bg-blue-500/20 dark:text-blue-200"
        }
      >
        {isWinter ? (
          <Snowflake className="h-3 w-3" aria-hidden="true" />
        ) : isSummer ? (
          <Sun className="h-3 w-3" aria-hidden="true" />
        ) : (
          <Home className="h-3 w-3" aria-hidden="true" />
        )}
        {categoryName}
      </Badge>
    </td>
  );
}

function InventoryMovementCells({ openingQty, closingQty }: { openingQty: number; closingQty: number }) {
  const movement = closingQty - openingQty;
  return (
    <>
      <td className="px-3 text-right font-mono text-sm text-muted-foreground">
        {Math.floor(openingQty).toLocaleString()} <span className="text-xs">BL</span>
      </td>
      <td className={`px-3 text-right font-mono font-semibold ${closingQty < 0 ? "text-red-600" : ""}`}>
        {Math.floor(closingQty).toLocaleString()} <span className="text-xs font-normal text-muted-foreground">BL</span>
      </td>
      <td
        className={`px-3 text-right font-mono font-semibold ${movement < 0 ? "text-red-600" : movement > 0 ? "text-green-600" : "text-muted-foreground"}`}
      >
        <span className="inline-flex items-center justify-end gap-1">
          {movement > 0 ? (
            <TrendingUp className="h-3.5 w-3.5" />
          ) : movement < 0 ? (
            <TrendingDown className="h-3.5 w-3.5" />
          ) : null}
          {movement > 0 ? "+" : ""}
          {Math.floor(movement).toLocaleString()} <span className="text-xs font-normal">BL</span>
        </span>
      </td>
    </>
  );
}

function InventoryQuantityCell({ closingQty, exactQty }: { closingQty: number; exactQty?: number | null }) {
  return (
    <td className={`px-3 text-right font-mono font-semibold ${closingQty < 0 ? "text-red-600" : ""}`}>
      <span>
        {exactQty === undefined
          ? Math.floor(closingQty).toLocaleString()
          : (exactQty?.toLocaleString(undefined, { maximumFractionDigits: 6 }) ?? "—")}
        <span className="ml-2 text-xs font-normal text-muted-foreground">BL</span>
      </span>
    </td>
  );
}

export function InventoryTableRow({
  item,
  index,
  isSelected,
  showMovement,
  openingInventoryMap,
  onSelect,
  stockQueryEnabled,
  navigate,
  formatAmount,
  canViewCost,
  exactQuantity,
}: {
  item: InventoryItem;
  index: number;
  isSelected: boolean;
  showMovement: boolean;
  openingInventoryMap: Map<number, number>;
  onSelect: (idx: number) => void;
  stockQueryEnabled: boolean;
  navigate: (path: string) => void;
  formatAmount: (amt: number) => string;
  canViewCost: boolean;
  /** Column filters are on: show the exact location quantity instead of whole bales. */
  exactQuantity: boolean;
}) {
  const { exactQty, closingQty } = rowQuantities(item, exactQuantity);
  const openingQty = showMovement ? openingInventoryMap.get(item.stockItemId) || 0 : 0;
  return (
    <tr
      data-testid={`row-item-desktop-${item.stockItemId}`}
      className={`h-12 cursor-pointer border-t border-border/60 transition-colors ${inventoryRowClassName(isSelected, closingQty < 0)}`}
      {...activationProps(() => onSelect(index), { role: null })}
    >
      <InventoryItemLinkCell item={item} stockQueryEnabled={stockQueryEnabled} navigate={navigate} />
      <InventoryCategoryCell categoryName={item.categoryName} />
      {showMovement ? (
        <InventoryMovementCells openingQty={openingQty} closingQty={closingQty} />
      ) : (
        <InventoryQuantityCell closingQty={closingQty} exactQty={exactQty} />
      )}
      {canViewCost && (
        <>
          <td className="px-3 text-right font-mono text-sm text-muted-foreground">
            {formatAmount(parseFloat(item.averageRate || "0"))}
          </td>
          <td className="px-3 text-right font-mono font-semibold">
            {formatAmount(closingQty * parseFloat(item.averageRate || "0"))}
          </td>
        </>
      )}
    </tr>
  );
}
