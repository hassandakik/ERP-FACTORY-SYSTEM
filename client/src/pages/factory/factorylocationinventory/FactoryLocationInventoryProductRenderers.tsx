import type { Currency } from "@/contexts/CurrencyContextValueProvider";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Package, Trash2, Tag } from "lucide-react";
import type { FactoryBaleProduct } from "./types";
import {
  createFactoryLocationProductRowRenderer,
  openRemoveBalesDialog,
  type FactoryLocationInventoryModel,
} from "./createFactoryLocationProductRowRenderer";
import { DELETE_BUTTON, labelledCheck, PRICE_INPUT, QTY_INPUT, REPRINT_BUTTON } from "../shared/proformaA11y";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, FactoryStockMessage } from "@/i18n/catalog/factory-stock";

type ProductRowRenderer = ReturnType<typeof createFactoryLocationProductRowRenderer>;
type MobileCardPartProps = { prod: FactoryBaleProduct; testIdSuffix: string; renderer: ProductRowRenderer };
type ProformaSelection = NonNullable<ReturnType<ProductRowRenderer["selections"]["get"]>>;

export function createFactoryLocationProductRenderers(
  inventory: FactoryLocationInventoryModel,
  nameFor: (articleCode: string | null | undefined, originalName: string) => string
) {
  const productRowRenderer = createFactoryLocationProductRowRenderer(inventory, nameFor);
  const {
    fmt,
    formatAmount,
    hideSellingPrice,
    navigate,
    proformaMode,
    selectedLocation,
    selections,
    toggleSelection,
    renderProductRow,
  } = productRowRenderer;

  const renderMobileCard = (prod: FactoryBaleProduct, testIdSuffix = "") => {
    const availableBales = prod.availableBaleCount ?? prod.baleCount - (prod.loadingCount ?? 0);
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
              {...labelledCheck(isSelected, nameFor(prod.articleCode, prod.productName))}
              onCheckedChange={() => toggleSelection(prod)}
              data-testid={`checkbox-mobile${testIdSuffix}-${prod.productId}`}
            />
          )}
          <Package className="h-4 w-4 text-muted-foreground" />
          <button
            onClick={() =>
              !proformaMode && navigate(`/factory/bale-product-history/${prod.productId}/${selectedLocation?.id}`)
            }
            className={`text-start font-medium flex-1 ${proformaMode ? "" : "text-primary hover:underline cursor-pointer"}`}
            data-testid={`link-mobile${testIdSuffix}-${prod.productId}`}
          >
            {nameFor(prod.articleCode, prod.productName)}
          </button>
          {prod.isInactive && (
            <Badge variant="outline" className="text-xs text-muted-foreground no-default-active-elevate shrink-0">
              <FactoryStockMessage k="factory-stock.inactive" />
            </Badge>
          )}
          {!proformaMode && (
            <MobileCardActions
              prod={prod}
              availableBales={availableBales}
              testIdSuffix={testIdSuffix}
              renderer={productRowRenderer}
            />
          )}
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground mb-2">
          <span>{prod.articleCode}</span>
          {prod.category && <span>| {prod.category}</span>}
        </div>
        {renderBaleQuantities({
          prod,
          proformaMode,
          availableBales,
          fmt,
          weightPerBale,
          hideSellingPrice,
          formatAmount,
        })}
        {proformaMode && isSelected && selection && (
          <MobileCardSelectionInputs
            prod={prod}
            selection={selection}
            testIdSuffix={testIdSuffix}
            renderer={productRowRenderer}
          />
        )}
      </div>
    );
  };
  return { renderProductRow, renderMobileCard };
}

function MobileCardSelectionInputs({
  prod,
  selection,
  testIdSuffix,
  renderer,
}: MobileCardPartProps & { selection: ProformaSelection }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { updateSelectionPrice, updateSelectionQty } = renderer;
  return (
    <div className="mt-2 pt-2 border-t flex items-center gap-2 flex-wrap">
      <span className="text-xs text-muted-foreground">{t("factory-stock.qty2")}</span>
      <NumericInput
        value={selection.selectedQty}
        onChange={(e) => updateSelectionQty(prod.productId, e.target.value)}
        className="w-20 text-end"
        {...QTY_INPUT}
        data-testid={`input-qty-mobile${testIdSuffix}-${prod.productId}`}
      />
      <span className="text-xs text-muted-foreground">/ {prod.baleCount}</span>
      <span className="text-xs text-muted-foreground ms-2">{t("factory-stock.price3")}</span>
      <NumericInput
        value={selection.pricePerBale}
        onChange={(e) => updateSelectionPrice(prod.productId, e.target.value)}
        className="w-24 text-end"
        {...PRICE_INPUT}
        data-testid={`input-price-mobile${testIdSuffix}-${prod.productId}`}
      />
    </div>
  );
}

function MobileCardActions({
  prod,
  availableBales,
  testIdSuffix,
  renderer,
}: MobileCardPartProps & { availableBales: number }) {
  const { canChangeExistingRecords, canReprint, handleReprintProduct } = renderer;
  return (
    <div className="flex items-center gap-0.5 ms-auto">
      {availableBales > 0 && canReprint && (
        <Button
          size="icon"
          variant="ghost"
          {...REPRINT_BUTTON}
          onClick={voidAsync(() => handleReprintProduct(prod))}
          data-testid={`button-reprint-mobile${testIdSuffix}-${prod.productId}`}
        >
          <Tag className="h-3.5 w-3.5" />
        </Button>
      )}
      {availableBales > 0 && canChangeExistingRecords && (
        <Button
          size="icon"
          variant="ghost"
          {...DELETE_BUTTON}
          onClick={() => openRemoveBalesDialog(renderer, prod, availableBales)}
          data-testid={`button-delete-mobile${testIdSuffix}-${prod.productId}`}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      )}
    </div>
  );
}

function renderBaleQuantities({
  prod,
  proformaMode,
  availableBales,
  fmt,
  weightPerBale,
  hideSellingPrice,
  formatAmount,
}: {
  prod: FactoryBaleProduct;
  proformaMode: boolean;
  availableBales: number;
  fmt: (n: number | null | undefined) => string;
  weightPerBale: number;
  hideSellingPrice: boolean;
  formatAmount: (amount: number | string | null | undefined, currency?: Currency) => string;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 text-sm">
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-muted-foreground">
          <FactoryStockMessage k="factory-stock.bales5" />{" "}
        </span>
        <span className="font-mono">{prod.baleCount - (prod.loadingCount ?? 0)}</span>
        {!proformaMode && !!prod.lostCount && (
          <Badge variant="outline" className="text-warning-soft-foreground">
            <FactoryStockMessage
              k="factory-stock.lostAvailable"
              params={{ lostCount: prod.lostCount, availableBales }}
            />
          </Badge>
        )}
      </div>
      <div className="text-end">
        <span className="text-muted-foreground">Wt/Bale: </span>
        <span className="font-mono">{fmt(weightPerBale)} KG</span>
      </div>
      <div>
        <span className="text-muted-foreground">
          <FactoryStockMessage k="factory-stock.totalKg2" />{" "}
        </span>
        <span className="font-mono">{fmt(prod.totalWeight)}</span>
      </div>
      {!hideSellingPrice && (
        <div className="text-end">
          <span className="text-muted-foreground">
            <FactoryStockMessage k="factory-stock.sellValue" />{" "}
          </span>
          <span className="font-mono font-medium">
            {formatAmount((prod.baleCount - (prod.loadingCount ?? 0)) * parseFloat(prod.sellingPrice || "0"))}
          </span>
        </div>
      )}
    </div>
  );
}
