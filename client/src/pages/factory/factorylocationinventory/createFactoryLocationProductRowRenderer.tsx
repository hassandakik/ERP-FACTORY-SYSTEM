// Extracted from ./FactoryLocationInventoryProductRenderers.tsx
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Package, Trash2, Tag } from "lucide-react";
import type { FactoryBaleProduct } from "./types";
import { catColor } from "./utils";
import type { useFactoryLocationInventory } from "./FactoryLocationInventoryModel";
import { labelledCheck, PRICE_INPUT, QTY_INPUT } from "../shared/proformaA11y";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText, FactoryStockMessage } from "@/i18n/catalog/factory-stock";

export type FactoryLocationInventoryModel = ReturnType<typeof useFactoryLocationInventory>;
type ProductRowPartProps = { prod: FactoryBaleProduct; testIdSuffix: string; inventory: FactoryLocationInventoryModel };
type ProformaSelection = NonNullable<ReturnType<FactoryLocationInventoryModel["selections"]["get"]>>;
type DeleteDialogSetters = Pick<FactoryLocationInventoryModel, "setDeleteDialogOpen" | "setDeleteProduct">;

/** Opens the remove-bales dialog for the bales of `prod` that are still available. */
export function openRemoveBalesDialog(setters: DeleteDialogSetters, prod: FactoryBaleProduct, availableBales: number) {
  setters.setDeleteProduct({
    ...prod,
    baleCount: availableBales,
    quantity: availableBales,
    loadingCount: 0,
    totalWeight: prod.totalWeight - (prod.lostWeight ?? 0),
  });
  setters.setDeleteDialogOpen(true);
}

/** The article's name (a link to its history, except while building a proforma) and its code. */
function ProductNameCell({
  prod,
  name,
  linked,
  onOpen,
  testId,
}: {
  prod: FactoryBaleProduct;
  name: string;
  linked: boolean;
  onOpen: () => void;
  testId: string;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <td className="px-3">
      <div className="flex items-center gap-1.5 flex-wrap">
        <button
          onClick={() => linked && onOpen()}
          className={`text-start font-medium leading-snug ${linked ? "hover:underline cursor-pointer" : ""}`}
          data-testid={testId}
        >
          {name}
        </button>
        {prod.isInactive && (
          <Badge variant="outline" className="text-xs text-muted-foreground no-default-active-elevate">
            {t("factory-stock.inactive")}
          </Badge>
        )}
      </div>
      {prod.articleCode && <div className="text-xs text-muted-foreground font-mono mt-0.5">{prod.articleCode}</div>}
    </td>
  );
}

export function createFactoryLocationProductRowRenderer(
  inventory: FactoryLocationInventoryModel,
  nameFor: (articleCode: string | null | undefined, originalName: string) => string
) {
  const {
    canChangeExistingRecords,
    canReprint,
    fmt,
    formatAmount,
    handleReprintProduct,
    hideSellingPrice,
    hiddenColumns,
    navigate,
    proformaMode,
    selectedLocation,
    selections,
    setDeleteDialogOpen,
    setDeleteProduct,
    toggleSelection,
    updateSelectionPrice,
    updateSelectionQty,
  } = inventory;
  const col = (key: string) => !hiddenColumns.has(key);
  const renderProductRow = (prod: FactoryBaleProduct, testIdSuffix = "") => {
    const { availableBales, weightPerBale } = getAvailableWeight(prod);
    const isSelected = selections.has(prod.productId);
    const selection = selections.get(prod.productId);
    const renderSellingColumn = () =>
      !hideSellingPrice &&
      col("sell_value") && (
        <td className="text-end px-3 font-mono">
          {formatAmount((prod.baleCount - (prod.loadingCount ?? 0)) * parseFloat(prod.sellingPrice || "0"))}
        </td>
      );
    return (
      <tr
        key={prod.productId}
        className={`h-12 transition-colors *:border-b hover:bg-primary/5 ${proformaMode && isSelected ? "bg-primary/5" : "even:bg-muted/40"}`}
        data-testid={`row-product${testIdSuffix}-${prod.productId}`}
      >
        {proformaMode && (
          <td className="px-2 text-center">
            <Checkbox
              {...labelledCheck(isSelected, nameFor(prod.articleCode, prod.productName))}
              onCheckedChange={() => toggleSelection(prod)}
              data-testid={`checkbox-product${testIdSuffix}-${prod.productId}`}
            />
          </td>
        )}
        <ProductNameCell
          prod={prod}
          name={nameFor(prod.articleCode, prod.productName)}
          linked={!proformaMode}
          onOpen={() => navigate(`/factory/bale-product-history/${prod.productId}/${selectedLocation?.id}`)}
          testId={`link-product${testIdSuffix}-${prod.productId}`}
        />
        {col("category") && (
          <td className="px-3">
            <Badge
              variant="outline"
              className={`text-xs font-medium no-default-active-elevate whitespace-nowrap ${catColor(prod.category)}`}
            >
              {prod.category || <FactoryStockMessage k="factory-stock.uncategorized" />}
            </Badge>
          </td>
        )}
        <td className="text-end px-3 font-mono whitespace-nowrap">
          <span>{prod.baleCount - (prod.loadingCount ?? 0)}</span>
          {isProductionMode(proformaMode, prod, fmt, availableBales)}
        </td>
        {proformaMode && (
          <ProformaSelectionCells
            prod={prod}
            selection={selection}
            isSelected={isSelected}
            testIdSuffix={testIdSuffix}
            inventory={inventory}
          />
        )}
        {col("avg_kg") && <td className="text-end px-3 font-mono">{fmt(weightPerBale)}</td>}
        {!hideSellingPrice && col("sell_price") && (
          <td className="text-end px-3 font-mono">{formatAmount(parseFloat(prod.sellingPrice || "0"))}</td>
        )}
        {renderSellingColumn()}
        {col("total_kg") && <td className="text-end px-3 font-mono">{fmt(prod.totalWeight)}</td>}
        {!proformaMode && col("actions") && (
          <ProductRowActions
            prod={prod}
            availableBales={availableBales}
            testIdSuffix={testIdSuffix}
            inventory={inventory}
          />
        )}
      </tr>
    );
  };
  return {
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
    toggleSelection,
    updateSelectionPrice,
    updateSelectionQty,
    renderProductRow,
  };
}

function ProductRowActions({
  prod,
  availableBales,
  testIdSuffix,
  inventory,
}: ProductRowPartProps & { availableBales: number }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { canChangeExistingRecords, canReprint, handleReprintProduct, myAccess, navigate, selectedLocation } =
    inventory;
  return (
    <td className="px-1 text-center">
      <div className="flex items-center justify-center gap-0.5">
        <Button
          size="icon"
          variant="ghost"
          className="h-7 w-7"
          title={t("factory-stock.viewDetails")}
          onClick={() => navigate(`/factory/bale-product-history/${prod.productId}/${selectedLocation?.id}`)}
          data-testid={`button-view-details${testIdSuffix}-${prod.productId}`}
        >
          <Package className="h-3.5 w-3.5" />
        </Button>
        {availableBales > 0 && canReprint && myAccess?.fullAccess && (
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            title={t("factory-stock.printBarcodes")}
            onClick={voidAsync(() => handleReprintProduct(prod))}
            data-testid={`button-print-barcodes${testIdSuffix}-${prod.productId}`}
          >
            <Tag className="h-3.5 w-3.5" />
          </Button>
        )}
        {availableBales > 0 && canChangeExistingRecords && (
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7 text-destructive"
            title={t("factory-stock.removeBales")}
            onClick={() => openRemoveBalesDialog(inventory, prod, availableBales)}
            data-testid={`button-delete-product${testIdSuffix}-${prod.productId}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </td>
  );
}

function ProformaSelectionCells({
  prod,
  selection,
  isSelected,
  testIdSuffix,
  inventory,
}: ProductRowPartProps & { selection: ProformaSelection | undefined; isSelected: boolean }) {
  const { updateSelectionPrice, updateSelectionQty } = inventory;
  return (
    <>
      <td className="text-end px-3">
        {isSelected && selection ? (
          <NumericInput
            value={selection.selectedQty}
            onChange={(e) => updateSelectionQty(prod.productId, e.target.value)}
            className="w-[70px] text-end ms-auto"
            {...QTY_INPUT}
            data-testid={`input-qty${testIdSuffix}-${prod.productId}`}
          />
        ) : (
          <span className="text-muted-foreground">-</span>
        )}
      </td>
      <td className="text-end px-3">
        {isSelected && selection ? (
          <NumericInput
            value={selection.pricePerBale}
            onChange={(e) => updateSelectionPrice(prod.productId, e.target.value)}
            className="w-[90px] text-end ms-auto"
            {...PRICE_INPUT}
            data-testid={`input-price${testIdSuffix}-${prod.productId}`}
          />
        ) : (
          <span className="text-muted-foreground">-</span>
        )}
      </td>
    </>
  );
}

function getAvailableWeight(prod: FactoryBaleProduct) {
  const availableBales = prod.availableBaleCount ?? prod.baleCount - (prod.loadingCount ?? 0);
  const weightPerBale = prod.baleCount > 0 ? prod.totalWeight / prod.baleCount : 0;
  return { availableBales, weightPerBale };
}

function isProductionMode(
  proformaMode: boolean,
  prod: FactoryBaleProduct,
  fmt: (n: number | null | undefined) => string,
  availableBales: number
) {
  return (
    !proformaMode &&
    !!prod.lostCount && (
      <div
        className="text-xs font-medium text-warning-soft-foreground whitespace-normal leading-tight"
        title={factoryStockText("factory-stock.lostWeightKg", { fmt: String(fmt(prod.lostWeight ?? 0)) })}
      >
        <FactoryStockMessage k="factory-stock.lost2" params={{ lostCount: prod.lostCount }} />
        <br />
        <FactoryStockMessage k="factory-stock.available" params={{ availableBales }} />
      </div>
    )
  );
}
