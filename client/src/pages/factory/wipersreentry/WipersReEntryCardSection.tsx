// Extracted from ./WipersReEntry.tsx to keep that module under the source-size cap.
import { Minus, Package, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { MobileBarcodeScanner } from "@/components/MobileBarcodeScanner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatLabelNum } from "@/lib/labelHtml";
import { productMatchesSearch } from "@shared/factoryProductSearch";
import { useWipersReEntryState } from "./useWipersReEntryState";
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
          <div className="table-responsive">
            <Table mobileLayout="cards">
              <CartTableHeader />
              <TableBody>
                {cart.map((item) => (
                  <TableRow key={item.productId} data-testid={`row-cart-${item.productId}`}>
                    <TableCell className="font-medium">{item.product.name}</TableCell>
                    <TableCell className="text-muted-foreground text-sm">
                      {item.product.articleCode || item.product.code}
                    </TableCell>
                    <TableCell className="text-end">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          aria-label={t("factory-raw.decrease")}
                          size="icon"
                          variant="ghost"
                          onClick={() => updateQty(item.productId, -1)}
                          data-testid={`button-qty-minus-${item.productId}`}
                        >
                          <Minus className="h-3 w-3" />
                        </Button>
                        <Input
                          className="w-14 text-center font-mono"
                          value={item.qty}
                          onChange={(e) => setQtyDirect(item.productId, e.target.value)}
                          aria-label={t("factory-raw.qty")}
                          data-testid={`input-qty-${item.productId}`}
                        />
                        <Button
                          aria-label={t("factory-raw.add")}
                          size="icon"
                          variant="ghost"
                          onClick={() => updateQty(item.productId, 1)}
                          data-testid={`button-qty-plus-${item.productId}`}
                        >
                          <Plus className="h-3 w-3" />
                        </Button>
                      </div>
                    </TableCell>
                    <TableCell className="text-end">
                      <Input
                        className="w-24 text-end font-mono ms-auto"
                        defaultValue={item.weightPerBaleKg}
                        onBlur={(e) => updateWeight(item.productId, e.target.value)}
                        aria-label={t("factory-raw.weightBaleKg")}
                        data-testid={`input-weight-${item.productId}`}
                      />
                    </TableCell>
                    <TableCell className="text-end font-mono">
                      {tNode("factory-raw.kg22", { value: formatLabelNum(item.qty * item.weightPerBaleKg) })}
                    </TableCell>
                    <TableCell>
                      <Select
                        value={item.finalizedBy?.toString() || "none"}
                        onValueChange={(v) => assignWorker(item.productId, v === "none" ? null : parseInt(v))}
                      >
                        <SelectTrigger
                          className="h-8 w-28"
                          aria-label={t("factory-raw.worker")}
                          data-testid={`select-worker-${item.productId}`}
                        >
                          <SelectValue placeholder={t("factory-raw.none")} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">{t("factory-raw.none")}</SelectItem>
                          {workers.map((w) => (
                            <SelectItem key={w.id} value={w.id.toString()}>
                              {w.fullName || w.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <Button
                        aria-label={t("factory-raw.remove")}
                        size="icon"
                        variant="ghost"
                        onClick={() => removeItem(item.productId)}
                        data-testid={`button-remove-${item.productId}`}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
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

function CartTableHeader() {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <TableHeader className="sticky top-0 z-30 bg-background">
      <TableRow>
        <TableHead>{t("factory-raw.product")}</TableHead>
        <TableHead>{t("factory-raw.articleCode")}</TableHead>
        <TableHead className="w-32 text-end">{t("factory-raw.qty")}</TableHead>
        <TableHead className="w-32 text-end">{t("factory-raw.weightBaleKg")}</TableHead>
        <TableHead className="text-end">{t("factory-raw.totalWeight")}</TableHead>
        <TableHead>{t("factory-raw.worker")}</TableHead>
        <TableHead className="w-10">
          <span className="sr-only">{t("factory-raw.actions")}</span>
        </TableHead>
      </TableRow>
    </TableHeader>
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
