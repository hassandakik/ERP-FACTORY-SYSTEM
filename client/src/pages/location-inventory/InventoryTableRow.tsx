import { DraftCell } from "./mhd/MhdDraftEditor";
import { useContext } from "react";
import { MhdName, MhdSales, SoldCell } from "./mhd/MhdSales";
// Extracted from ./InventoryTable.tsx
import { Home, Package, Snowflake, Sun, TrendingUp, TrendingDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { activationProps } from "@/lib/keyboardActivation";
import type { InventoryItem, StockMovementItem } from "./locationInventoryTypes";
import { readLocationQuantity } from "./locationItemHeaders";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

function inventoryRowClassName(isSelected: boolean, isNegative: boolean) {
  if (isSelected) {
    return isNegative
      ? "bg-destructive-soft ring-1 ring-inset ring-destructive/50"
      : "bg-brand-soft/90 ring-1 ring-inset ring-brand/50";
  }
  return isNegative
    ? "bg-destructive-soft hover:bg-destructive-soft"
    : "even:bg-brand-soft/40 hover:bg-brand-soft/70/[0.035]";
}

function rowQuantities(item: InventoryItem, exactQuantity: boolean) {
  if (!exactQuantity) return { exactQty: undefined, closingQty: parseFloat(item.quantity || "0") };
  const exactQty = readLocationQuantity(item);
  return { exactQty, closingQty: exactQty ?? 0 };
}

function InventoryItemLinkCell({
  item,
  openMovement,
  navigate,
}: {
  item: InventoryItem;
  openMovement?: (item: StockMovementItem) => void;
  navigate: (path: string) => void;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const historyPath = `/locations/${item.locationId}/stock-items/${item.stockItemId}/history`;
  const content = (
    <span className="flex items-center gap-2.5 min-w-0">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-brand-soft-border bg-brand/10 text-brand-soft-foreground">
        <Package className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="truncate font-semibold text-foreground hover:text-brand-soft-foreground">
        <MhdName id={item.stockItemId} name={item.stockItemName} />
      </span>
      {/* The code is a column on desktop search; phone cards show it under the name. */}
      <span className="hidden font-mono text-xs font-normal text-muted-foreground in-data-[mobile-cards=true]:inline">
        {item.stockItemCode}
      </span>
      {item.stockItemActive === false && (
        <Badge variant="outline" className="text-xs shrink-0">
          {t("location-inventory.inactive")}
        </Badge>
      )}
    </span>
  );
  const props = {
    className: "text-start text-primary hover:underline cursor-pointer w-full min-w-0",
    "data-testid": `link-item-desktop-${item.stockItemId}`,
  };
  return (
    <td className="px-3 font-medium min-w-0">
      {openMovement ? (
        <button
          type="button"
          {...props}
          onClick={(event) => {
            event.stopPropagation();
            openMovement(item);
          }}
        >
          {content}
        </button>
      ) : (
        <a
          {...props}
          href={historyPath}
          onClick={(event) => {
            event.stopPropagation();
            event.preventDefault();
            navigate(historyPath);
          }}
        >
          {content}
        </a>
      )}
    </td>
  );
}

const CATEGORY_BADGE_BASE = "inline-flex gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium";
const CATEGORY_TONES = {
  winter: {
    tone: "border-brand-soft-border bg-brand-soft/90 text-brand-soft-foreground",
    Icon: Snowflake,
  },
  summer: {
    tone: "border-warning-soft-border bg-warning-soft/90 text-warning-soft-foreground",
    Icon: Sun,
  },
  other: {
    tone: "border-brand-soft-border bg-brand-soft/90 text-brand-soft-foreground",
    Icon: Home,
  },
};

function CategoryBadge({ categoryName }: { categoryName: string | null | undefined }) {
  if (!categoryName) return <span className="text-muted-foreground text-xs">—</span>;
  const category = categoryName.toLowerCase();
  const { tone, Icon } = category.includes("winter")
    ? CATEGORY_TONES.winter
    : category.includes("summer")
      ? CATEGORY_TONES.summer
      : CATEGORY_TONES.other;
  return (
    <Badge variant="secondary" className={`${CATEGORY_BADGE_BASE} ${tone}`}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {categoryName}
    </Badge>
  );
}

function InventoryCategoryCell({ categoryName }: { categoryName?: string | null }) {
  return (
    <td className="px-3">
      <CategoryBadge categoryName={categoryName} />
    </td>
  );
}

function InventoryMovementCells({ openingQty, closingQty }: { openingQty: number; closingQty: number }) {
  const movement = closingQty - openingQty;
  return (
    <>
      <td className="px-3 text-end font-mono text-sm text-muted-foreground">
        {Math.floor(openingQty).toLocaleString()} <span className="text-xs">BL</span>
      </td>
      <td
        className={`px-3 text-end font-mono font-semibold ${closingQty < 0 ? "text-destructive-soft-foreground" : ""}`}
      >
        {Math.floor(closingQty).toLocaleString()} <span className="text-xs font-normal text-muted-foreground">BL</span>
      </td>
      <td
        className={`px-3 text-end font-mono font-semibold ${movement < 0 ? "text-destructive-soft-foreground" : movement > 0 ? "text-success-soft-foreground" : "text-muted-foreground"}`}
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
    <td className={`px-3 text-end font-mono font-semibold ${closingQty < 0 ? "text-destructive-soft-foreground" : ""}`}>
      <span>
        {exactQty === undefined
          ? Math.floor(closingQty).toLocaleString()
          : (exactQty?.toLocaleString(undefined, { maximumFractionDigits: 6 }) ?? "—")}
        <span className="ms-2 text-xs font-normal text-muted-foreground">BL</span>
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
  openMovement,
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
  openMovement?: (item: StockMovementItem) => void;
  navigate: (path: string) => void;
  formatAmount: (amt: number) => string;
  canViewCost: boolean;
  /** Column filters are on: show the exact location quantity instead of whole bales. */
  exactQuantity: boolean;
}) {
  const mhd = useContext(MhdSales);
  const { exactQty, closingQty } = rowQuantities(item, exactQuantity);
  const openingQty = showMovement ? openingInventoryMap.get(item.stockItemId) || 0 : 0;
  return (
    <tr
      data-testid={`row-item-desktop-${item.stockItemId}`}
      className={`has-[td[data-mhd-selected=true]]:bg-success/10 h-12 cursor-pointer border-t border-border/60 transition-colors ${inventoryRowClassName(isSelected, closingQty < 0)}`}
      {...activationProps(() => onSelect(index), { role: null })}
    >
      <InventoryItemLinkCell item={item} openMovement={openMovement} navigate={navigate} />
      {mhd ? (
        <>
          {canViewCost && (
            <td className="px-3 text-end font-mono text-sm">{formatAmount(parseFloat(item.averageRate || "0"))}</td>
          )}
          <InventoryQuantityCell closingQty={closingQty} exactQty={exactQty} />
          <DraftCell row={item} />
          <SoldCell id={item.stockItemId} />
        </>
      ) : (
        <>
          <InventoryCategoryCell categoryName={item.categoryName} />
          {showMovement ? (
            <InventoryMovementCells openingQty={openingQty} closingQty={closingQty} />
          ) : (
            <InventoryQuantityCell closingQty={closingQty} exactQty={exactQty} />
          )}
          {canViewCost && (
            <>
              <td className="px-3 text-end font-mono text-sm text-muted-foreground">
                {formatAmount(parseFloat(item.averageRate || "0"))}
              </td>
              <td className="px-3 text-end font-mono font-semibold">
                {formatAmount(closingQty * parseFloat(item.averageRate || "0"))}
              </td>
            </>
          )}
        </>
      )}
    </tr>
  );
}
