// Extracted from ./AddPriceLineDialog.tsx
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CatalogStockItem } from "@/pages/factory/factoryproformas/types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function AddPriceLineDialogSection1({
  catalogSelectedItem,
  setCatalogSelectedItem,
  setCatalogSearch,
  setNewLine,
  newLine,
  priceListMap,
}: {
  catalogSelectedItem: CatalogStockItem;
  setCatalogSelectedItem: Dispatch<SetStateAction<CatalogStockItem | null>>;
  setCatalogSearch: Dispatch<SetStateAction<string>>;
  setNewLine: Dispatch<
    SetStateAction<{ articleCode: string; productName: string; quantity: string; pricePerBale: string }>
  >;
  newLine: { articleCode: string; productName: string; quantity: string; pricePerBale: string };
  priceListMap: { [k: string]: string };
}) {
  return (
    <div className="space-y-4">
      {/* Selected item chip with change button */}
      <div className="flex items-center gap-2 p-3 rounded-md bg-muted">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold truncate">{catalogSelectedItem.name}</p>
          {catalogSelectedItem.code && (
            <p className="text-xs text-muted-foreground font-mono">{catalogSelectedItem.code}</p>
          )}
        </div>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setCatalogSelectedItem(null);
            setCatalogSearch("");
            setNewLine((prev) => ({
              ...prev,
              articleCode: "",
              productName: "",
              quantity: "",
              pricePerBale: "",
            }));
          }}
          data-testid="button-change-item"
        >
          Change
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="text-sm font-medium mb-1 block">Quantity</label>
          <Input
            type="number"
            placeholder="e.g. 10"
            value={newLine.quantity}
            onChange={(e) => setNewLine({ ...newLine, quantity: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp" || e.key === "ArrowDown") e.preventDefault();
            }}
            autoFocus
            data-testid="input-line-quantity"
          />
        </div>
        <div>
          <label className="text-sm font-medium mb-1 block">Price per Bale</label>
          <Input
            type="number"
            step="0.01"
            placeholder="e.g. 45.00"
            value={newLine.pricePerBale}
            onChange={(e) => setNewLine({ ...newLine, pricePerBale: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp" || e.key === "ArrowDown") e.preventDefault();
            }}
            data-testid="input-line-price"
          />
          {catalogSelectedItem?.code && priceListMap[catalogSelectedItem.code] && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1">
              Auto-filled from price list — you can override
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
