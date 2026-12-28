// Extracted from ./AddPriceLineDialog.tsx
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import type { CatalogStockItem } from "@/pages/factory/factory-proformas/types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function AddPriceLineItemFields({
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
  const { t } = useModuleTranslation(factorySalesCatalog);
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
          {t("factory-sales.change")}
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="text-sm font-medium mb-1 block">{t("factory-sales.quantity")}</label>
          <NumericInput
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
          <label className="text-sm font-medium mb-1 block">{t("factory-sales.pricePerBale")}</label>
          <NumericInput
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
            <p className="text-xs text-success-soft-foreground mt-1">{t("factory-sales.autoFilledFromPrice")}</p>
          )}
        </div>
      </div>
    </div>
  );
}
