import { posCatalog } from "@/i18n/catalog/pos";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { avatarColor } from "@/lib/avatars";
import { cn } from "@/lib/utils";
import type { InventoryItem } from "./posTypes";

interface InventoryItemCardProps {
  id: string;
  item: InventoryItem;
  /** The price a new line starts with, already formatted; empty when the item has none. */
  price: string;
  selected: boolean;
  onPointerMove: (x: number, y: number) => void;
  onChoose: () => void;
}

/** One item to sell: its code, name, price and what is left. Items of one kind (the first word) share a colour. */
export function InventoryItemCard({ id, item, price, selected, onPointerMove, onChoose }: InventoryItemCardProps) {
  const { t } = useModuleTranslation(posCatalog);
  const isOut = item.stock === 0;
  const isLow = !isOut && item.stock < 10;
  const left = Math.round(item.stock).toLocaleString();
  return (
    <button
      type="button"
      id={id}
      role="option"
      aria-selected={selected}
      tabIndex={-1}
      data-pos-keyboard-selected={selected ? "true" : undefined}
      className={cn(
        "flex min-w-0 flex-col items-start gap-1.5 rounded-xl border p-3 text-start transition-shadow hover:shadow-md",
        avatarColor(item.name.trim().split(/\s+/)[0] ?? ""),
        selected && "ring-2 ring-primary",
        isOut && !selected && "opacity-50"
      )}
      onMouseMove={(event) => onPointerMove(event.clientX, event.clientY)}
      onClick={onChoose}
      data-testid={`button-select-item-${item.stockItemId ?? item.code}`}
    >
      <span className="max-w-full truncate rounded-md border border-current/25 bg-background/60 px-1.5 py-0.5 text-[11px] font-medium">
        {item.code}
      </span>
      <span className="line-clamp-2 text-sm font-semibold leading-tight text-foreground">{item.name}</span>
      <span className="mt-auto flex w-full flex-wrap items-baseline justify-between gap-x-2">
        <span className="text-base font-semibold tabular-nums text-foreground">{price}</span>
        <span
          className={cn(
            "text-xs",
            isOut && "font-semibold text-destructive",
            isLow && "font-semibold text-warning-soft-foreground",
            !isOut && !isLow && "text-foreground/70"
          )}
        >
          {isOut ? t("pos.out") : t("pos.itemsLeft", { count: left })}
        </span>
      </span>
    </button>
  );
}
