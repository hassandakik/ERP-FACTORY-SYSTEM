import { formatUsd } from "@/lib/moneyDisplay";
/**
 * AddPriceLineDialog — extracted from FactoryProformas.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import type { useFactoryProformasModel } from "../useFactoryProformasModel";
import { SearchField } from "@/components/ui/search-field";

type FactoryProformasModel = ReturnType<typeof useFactoryProformasModel>;
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BookOpen, PenLine } from "lucide-react";
import { AddPriceLineItemFields } from "./AddPriceLineItemFields";
import { PRICE_PER_BALE_INPUT, QUANTITY_INPUT } from "@/pages/factory/shared/proformaA11y";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function AddPriceLineDialog({
  addLineMode,
  addLineMutation,
  allStockItems,
  catalogSearch,
  catalogSelectedItem,
  handleAddLine,
  isAddLineOpen,
  newLine,
  priceListMap,
  setAddLineMode,
  setCatalogSearch,
  setCatalogSelectedItem,
  setIsAddLineOpen,
  setNewLine,
}: {
  addLineMode: FactoryProformasModel["addLineMode"];
  addLineMutation: FactoryProformasModel["addLineMutation"];
  allStockItems: FactoryProformasModel["allStockItems"];
  catalogSearch: FactoryProformasModel["catalogSearch"];
  catalogSelectedItem: FactoryProformasModel["catalogSelectedItem"];
  handleAddLine: FactoryProformasModel["handleAddLine"];
  isAddLineOpen: FactoryProformasModel["isAddLineOpen"];
  newLine: FactoryProformasModel["newLine"];
  priceListMap: FactoryProformasModel["priceListMap"];
  setAddLineMode: FactoryProformasModel["setAddLineMode"];
  setCatalogSearch: FactoryProformasModel["setCatalogSearch"];
  setCatalogSelectedItem: FactoryProformasModel["setCatalogSelectedItem"];
  setIsAddLineOpen: FactoryProformasModel["setIsAddLineOpen"];
  setNewLine: FactoryProformasModel["setNewLine"];
}) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <Dialog
      open={isAddLineOpen}
      onOpenChange={(open) => {
        setIsAddLineOpen(open);
        if (!open) {
          setCatalogSelectedItem(null);
          setCatalogSearch("");
        }
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("factory-sales.addPriceLine")}</DialogTitle>
        </DialogHeader>

        {/* Mode toggle */}
        <div className="flex rounded-md border overflow-hidden w-full">
          <button
            className={`flex-1 flex items-center justify-center gap-2 py-2 text-sm font-medium transition-colors ${addLineMode === "catalog" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover-elevate"}`}
            onClick={() => {
              setAddLineMode("catalog");
              setCatalogSelectedItem(null);
              setCatalogSearch("");
              setNewLine({
                articleCode: "",
                productName: "",
                quantity: newLine.quantity,
                pricePerBale: newLine.pricePerBale,
              });
            }}
            data-testid="button-mode-catalog"
          >
            <BookOpen className="h-4 w-4" />
            {t("factory-sales.fromCatalog")}
          </button>
          <button
            className={`flex-1 flex items-center justify-center gap-2 py-2 text-sm font-medium transition-colors ${addLineMode === "manual" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover-elevate"}`}
            onClick={() => {
              setAddLineMode("manual");
              setCatalogSelectedItem(null);
              setNewLine({ articleCode: "", productName: "", quantity: "", pricePerBale: "" });
            }}
            data-testid="button-mode-manual"
          >
            <PenLine className="h-4 w-4" />
            {t("factory-sales.manualEntry")}
          </button>
        </div>

        <div className="space-y-4 py-1">
          {addLineMode === "catalog" ? (
            <>
              {/* Item picker */}
              {!catalogSelectedItem ? (
                <div className="space-y-2">
                  <SearchField
                    placeholder={t("factory-sales.searchByNameOr")}
                    value={catalogSearch}
                    onValueChange={setCatalogSearch}
                    autoFocus
                    data-testid="input-catalog-search"
                  />
                  <div className="border rounded-md overflow-hidden max-h-64 overflow-y-auto">
                    {allStockItems.length === 0 ? (
                      <p className="text-sm text-muted-foreground text-center py-6">
                        {t("factory-sales.loadingItems")}
                      </p>
                    ) : (
                      (() => {
                        const q = catalogSearch.toLowerCase().trim();
                        const filtered = q
                          ? allStockItems.filter(
                              (item) => item.name?.toLowerCase().includes(q) || item.code?.toLowerCase().includes(q)
                            )
                          : allStockItems;
                        if (filtered.length === 0)
                          return (
                            <p className="text-sm text-muted-foreground text-center py-6">
                              {tNode("factory-sales.noItemsMatch", { catalogSearch })}
                            </p>
                          );
                        return filtered.map((item) => (
                          <button
                            key={item.id}
                            className="w-full flex items-center justify-between px-3 py-2.5 text-start hover-elevate border-b last:border-b-0"
                            onClick={() => {
                              setCatalogSelectedItem(item);
                              setNewLine((prev) => ({
                                ...prev,
                                articleCode: item.code || "",
                                productName: item.name || "",
                                pricePerBale: item.code && priceListMap[item.code] ? priceListMap[item.code] : "",
                              }));
                            }}
                            data-testid={`button-catalog-item-${item.id}`}
                          >
                            <div>
                              <p className="text-sm font-medium">{item.name}</p>
                              {item.code && <p className="text-xs text-muted-foreground font-mono">{item.code}</p>}
                            </div>
                            <div className="flex items-center gap-2 ms-2 shrink-0">
                              {item.code && priceListMap[item.code] && (
                                <span className="text-xs font-medium text-success-soft-foreground">
                                  {formatUsd(parseFloat(priceListMap[item.code]))}
                                </span>
                              )}
                              {item.stockGroup?.name && (
                                <span className="text-xs text-muted-foreground">{item.stockGroup.name}</span>
                              )}
                            </div>
                          </button>
                        ));
                      })()
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {tNode("factory-sales.itemsInCatalog", { count: allStockItems.length })}
                  </p>
                </div>
              ) : (
                <AddPriceLineItemFields
                  catalogSelectedItem={catalogSelectedItem}
                  setCatalogSelectedItem={setCatalogSelectedItem}
                  setCatalogSearch={setCatalogSearch}
                  setNewLine={setNewLine}
                  newLine={newLine}
                  priceListMap={priceListMap}
                />
              )}
            </>
          ) : (
            /* Manual mode — existing form */
            <>
              <div>
                <label className="text-sm font-medium mb-1 block">{t("factory-sales.articleCode")}</label>
                <LineArticleCodeSection newLine={newLine} setNewLine={setNewLine} />
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">{t("factory-sales.productName")}</label>
                <Input
                  placeholder={t("factory-sales.eGMixedCotton")}
                  value={newLine.productName}
                  onChange={(e) => setNewLine({ ...newLine, productName: e.target.value })}
                  data-testid="input-line-product-name"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-medium mb-1 block">{t("factory-sales.quantity")}</label>
                  <Input
                    {...QUANTITY_INPUT}
                    value={newLine.quantity}
                    onChange={(e) => setNewLine({ ...newLine, quantity: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowUp" || e.key === "ArrowDown") e.preventDefault();
                    }}
                    data-testid="input-line-quantity"
                  />
                </div>
                <div>
                  <label className="text-sm font-medium mb-1 block">{t("factory-sales.pricePerBale")}</label>
                  <Input
                    {...PRICE_PER_BALE_INPUT}
                    value={newLine.pricePerBale}
                    onChange={(e) => setNewLine({ ...newLine, pricePerBale: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowUp" || e.key === "ArrowDown") e.preventDefault();
                    }}
                    data-testid="input-line-price"
                  />
                </div>
              </div>
            </>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setIsAddLineOpen(false)} data-testid="button-cancel-add-line">
              {t("factory-sales.cancel")}
            </Button>
            <Button
              onClick={handleAddLine}
              disabled={
                !newLine.articleCode ||
                !newLine.productName ||
                !newLine.quantity ||
                !newLine.pricePerBale ||
                (addLineMode === "catalog" && !catalogSelectedItem)
              }
              isLoading={addLineMutation.isPending && t("factory-sales.adding")}
              data-testid="button-confirm-add-line"
            >
              {t("factory-sales.addLine")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function LineArticleCodeSection({
  newLine,
  setNewLine,
}: {
  newLine: FactoryProformasModel["newLine"];
  setNewLine: FactoryProformasModel["setNewLine"];
}) {
  return (
    <Input
      placeholder="e.g. 101"
      value={newLine.articleCode}
      onChange={(e) => setNewLine({ ...newLine, articleCode: e.target.value })}
      data-testid="input-line-article-code"
    />
  );
}
