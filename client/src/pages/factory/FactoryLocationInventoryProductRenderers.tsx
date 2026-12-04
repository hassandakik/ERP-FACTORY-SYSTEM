import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Package, Trash2, Tag } from "lucide-react";
import type { FactoryBaleProduct } from "./factorylocationinventory/types";
import {
  createFactoryLocationProductRowRenderer,
  type FactoryLocationInventoryModel,
} from "./createFactoryLocationProductRowRenderer";

export function createFactoryLocationProductRenderers(
  inventory: FactoryLocationInventoryModel,
  nameFor: (articleCode: string | null | undefined, originalName: string) => string
) {
  const productRowRenderer = createFactoryLocationProductRowRenderer(inventory, nameFor);
  const {
    canChangeExistingRecords,
    canReprint,
    fmt,
    formatAmount,
    handleReprintProduct,
    hideSellingPrice,
    navigate,
    proformaMode,
    selectedLocation,
    selections,
    setDeleteDialogOpen,
    setDeleteProduct,
    setDeleteQty,
    toggleSelection,
    updateSelectionPrice,
    updateSelectionQty,
    renderProductRow,
  } = productRowRenderer;

  const renderMobileCard = (prod: FactoryBaleProduct, testIdSuffix = "") => {
    const weightPerBale = prod.baleCount > 0 ? prod.totalWeight / prod.baleCount : 0;
    const isSelected = selections.has(prod.productId);
    const selection = selections.get(prod.productId);
    return (
      <div
        key={prod.productId}
        className={`inventory-mobile-card rounded-xl border p-3 ${proformaMode && isSelected ? "ring-2 ring-primary border-primary" : ""}`}
        data-testid={`card-product${testIdSuffix}-${prod.productId}`}
      >
        <div className="flex items-center gap-2 mb-2">
          {proformaMode && (
            <Checkbox
              checked={isSelected}
              onCheckedChange={() => toggleSelection(prod)}
              aria-label={nameFor(prod.articleCode, prod.productName)}
              data-testid={`checkbox-mobile${testIdSuffix}-${prod.productId}`}
            />
          )}
          <Package className="h-4 w-4 text-muted-foreground" />
          <button
            onClick={() =>
              !proformaMode && navigate(`/factory/bale-product-history/${prod.productId}/${selectedLocation?.id}`)
            }
            className={`text-left font-medium flex-1 ${proformaMode ? "" : "text-primary hover:underline cursor-pointer"}`}
            data-testid={`link-mobile${testIdSuffix}-${prod.productId}`}
          >
            {nameFor(prod.articleCode, prod.productName)}
          </button>
          {prod.isInactive && (
            <Badge variant="outline" className="text-xs text-muted-foreground no-default-active-elevate shrink-0">
              Inactive
            </Badge>
          )}
          {!proformaMode && (
            <div className="flex items-center gap-0.5 ml-auto">
              {canReprint && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  onClick={() => handleReprintProduct(prod)}
                  aria-label="Reprint"
                  data-testid={`button-reprint-mobile${testIdSuffix}-${prod.productId}`}
                >
                  <Tag className="h-3.5 w-3.5" />
                </Button>
              )}
              {canChangeExistingRecords && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 text-destructive"
                  onClick={() => {
                    setDeleteProduct(prod);
                    setDeleteQty(1);
                    setDeleteDialogOpen(true);
                  }}
                  aria-label="Delete"
                  data-testid={`button-delete-mobile${testIdSuffix}-${prod.productId}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground mb-2">
          <span>{prod.articleCode}</span>
          {prod.category && <span>| {prod.category}</span>}
        </div>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-muted-foreground">Bales: </span>
            <span className="font-mono">{prod.baleCount - (prod.loadingCount ?? 0)}</span>
          </div>
          <div className="text-right">
            <span className="text-muted-foreground">Wt/Bale: </span>
            <span className="font-mono">{fmt(weightPerBale)} KG</span>
          </div>
          <div>
            <span className="text-muted-foreground">Total KG: </span>
            <span className="font-mono">{fmt(prod.totalWeight)}</span>
          </div>
          {!hideSellingPrice && (
            <div className="text-right">
              <span className="text-muted-foreground">Sell Value: </span>
              <span className="font-mono font-medium">
                {formatAmount((prod.baleCount - (prod.loadingCount ?? 0)) * parseFloat(prod.sellingPrice || "0"))}
              </span>
            </div>
          )}
        </div>
        {proformaMode && isSelected && selection && (
          <div className="mt-2 pt-2 border-t flex items-center gap-2 flex-wrap">
            <span className="text-xs text-muted-foreground">Qty:</span>
            <Input
              type="number"
              value={selection.selectedQty}
              onChange={(e) => updateSelectionQty(prod.productId, e.target.value)}
              className="w-20 text-right"
              aria-label="Qty"
              min={1}
              data-testid={`input-qty-mobile${testIdSuffix}-${prod.productId}`}
            />
            <span className="text-xs text-muted-foreground">/ {prod.baleCount}</span>
            <span className="text-xs text-muted-foreground ml-2">Price:</span>
            <Input
              type="number"
              value={selection.pricePerBale}
              onChange={(e) => updateSelectionPrice(prod.productId, e.target.value)}
              className="w-24 text-right"
              aria-label="Price/Bale"
              step="0.01"
              data-testid={`input-price-mobile${testIdSuffix}-${prod.productId}`}
            />
          </div>
        )}
      </div>
    );
  };
  return { renderProductRow, renderMobileCard };
}
