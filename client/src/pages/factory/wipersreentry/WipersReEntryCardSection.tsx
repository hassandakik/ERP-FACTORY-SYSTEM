// Extracted from ./WipersReEntry.tsx to keep that module under the source-size cap.
import { Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { MobileBarcodeScanner } from "@/components/MobileBarcodeScanner";
import { formatLabelNum } from "@/lib/labelHtml";
import { productMatchesSearch } from "@shared/factoryProductSearch";
import { useWipersReEntryState } from "./useWipersReEntryState";
import { WipersCartTable } from "./WipersCartTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, factoryRawText } from "@/i18n/catalog/factory-raw";

export function WipersReEntryCardSection({
  addToCart,
  assignWorker,
  cart,
  entryDate,
  filteredProducts,
  handleKeyDown,
  productsLoading,
  removeItem,
  scanRef,
  searchError,
  searchInput,
  selectedLocationId,
  setConfirmOpen,
  setQtyDirect,
  setSearchError,
  setSearchInput,
  setShowDropdown,
  showDropdown,
  toast,
  totalKg,
  totalQty,
  updateQty,
  updateWeight,
  wiperProducts,
  workers,
}: Pick<
  ReturnType<typeof useWipersReEntryState>,
  | "addToCart"
  | "assignWorker"
  | "cart"
  | "entryDate"
  | "filteredProducts"
  | "handleKeyDown"
  | "productsLoading"
  | "removeItem"
  | "scanRef"
  | "searchError"
  | "searchInput"
  | "selectedLocationId"
  | "setConfirmOpen"
  | "setQtyDirect"
  | "setSearchError"
  | "setSearchInput"
  | "setShowDropdown"
  | "showDropdown"
  | "toast"
  | "totalKg"
  | "totalQty"
  | "updateQty"
  | "updateWeight"
  | "wiperProducts"
  | "workers"
>) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  return (
    <Card>
      <BalesCardHeader />
      <CardContent className="space-y-4">
        {/* Product search */}
        <div className="relative">
          <Input
            ref={scanRef}
            placeholder={t("factory-raw.searchWipersGarbageProduct")}
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setShowDropdown(true);
              setSearchError("");
            }}
            onFocus={() => setShowDropdown(true)}
            onBlur={() => setTimeout(() => setShowDropdown(false), 150)}
            onKeyDown={handleKeyDown}
            data-testid="input-product-search"
          />
          <MobileBarcodeScanner
            onScan={(code) => {
              const match = wiperProducts.find((product) => productMatchesSearch(product, code));
              if (match) addToCart(match);
              else {
                setSearchInput(code);
                setSearchError(factoryRawText("factory-raw.unknownProduct", { code }));
              }
            }}
            className="mt-2"
          />
          {searchError && <p className="text-xs text-destructive mt-1">{searchError}</p>}
          {showDropdown && filteredProducts.length > 0 && (
            <div className="absolute z-50 start-0 end-0 mt-1 bg-popover border rounded-md shadow-md max-h-60 overflow-y-auto">
              {filteredProducts.map((p) => (
                <button
                  key={p.id}
                  className="w-full text-start px-3 py-2 text-sm hover-elevate flex items-center justify-between gap-2"
                  onMouseDown={() => addToCart(p)}
                  data-testid={`option-product-${p.id}`}
                >
                  <span>{p.name}</span>
                  <span className="text-xs text-muted-foreground">{p.articleCode}</span>
                </button>
              ))}
            </div>
          )}
          {productsLoading && <p className="text-xs text-muted-foreground mt-1">{t("factory-raw.loadingProducts")}</p>}
          {!productsLoading && wiperProducts.length === 0 && (
            <p className="text-xs text-muted-foreground mt-1">{t("factory-raw.noWipersGarbageProducts")}</p>
          )}
        </div>

        {/* Cart table */}
        {cart.length > 0 ? (
          <WipersCartTable
            cart={cart}
            workers={workers}
            {...{ updateQty, setQtyDirect, updateWeight, assignWorker, removeItem }}
          />
        ) : (
          <div className="py-8 text-center text-muted-foreground text-sm">{t("factory-raw.searchAndAddWipers")}</div>
        )}

        {/* Cart summary + submit */}
        {cart.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t">
            <div className="flex gap-4 text-sm">
              <TotalBalesSection totalQty={totalQty} />
              <span>
                {tNode("factory-raw.totalWeight2", {
                  span: (
                    <span className="font-semibold font-mono" data-testid="text-total-kg">
                      {tNode("factory-raw.kg23", { totalKg: formatLabelNum(totalKg) })}
                    </span>
                  ),
                })}
              </span>
            </div>
            <Button
              onClick={() => {
                if (!entryDate) {
                  toast({
                    title: t("factory-raw.missingInformation"),
                    description: t("factory-raw.entryDateIsRequired"),
                    variant: "destructive",
                  });
                  return;
                }
                if (!selectedLocationId) {
                  toast({
                    title: t("factory-raw.missingInformation"),
                    description: t("factory-raw.warehouseLocationIsRequired"),
                    variant: "destructive",
                  });
                  return;
                }
                setConfirmOpen(true);
              }}
              data-testid="button-submit"
            >
              {tNode("factory-raw.createBales2", { count: Number(totalQty), totalQty })}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function BalesCardHeader() {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <CardHeader className="pb-3">
      <CardTitle className="text-base flex items-center gap-2">
        <Package className="h-4 w-4" />
        {t("factory-raw.wipersProducts")}
      </CardTitle>
    </CardHeader>
  );
}

function TotalBalesSection({ totalQty }: { totalQty: number }) {
  const { tNode } = useModuleTranslation(factoryRawCatalog);
  return (
    <span>
      {tNode("factory-raw.totalBales2", {
        totalQty: (
          <span className="font-semibold font-mono" data-testid="text-total-qty">
            {totalQty}
          </span>
        ),
      })}
    </span>
  );
}
