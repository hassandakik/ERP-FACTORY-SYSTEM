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
import { BookOpen, PenLine } from "lucide-react";
import { AddPriceLineItemFields } from "./AddPriceLineItemFields";
import { PRICE_PER_BALE_INPUT, QUANTITY_INPUT } from "@/pages/factory/shared/proformaA11y";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { type KeyboardEvent } from "react";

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
  const form = useLinkedDialogForm(newLine);
  return (
    <FormDialog
      open={isAddLineOpen}
      onOpenChange={(open) => {
        setIsAddLineOpen(open);
        if (!open) {
          setCatalogSelectedItem(null);
          setCatalogSearch("");
        }
      }}
      form={form}
      title={t("factory-sales.addPriceLine")}
      onSubmit={handleAddLine}
      submit={{
        disabled:
          !newLine.articleCode ||
          !newLine.productName ||
          !newLine.quantity ||
          !newLine.pricePerBale ||
          (addLineMode === "catalog" && !catalogSelectedItem),
        label: t("factory-sales.addLine"),
        pendingLabel: t("factory-sales.adding"),
        testId: "button-confirm-add-line",
      }}
      pending={addLineMutation.isPending}
      cancel={{ label: t("factory-sales.cancel"), testId: "button-cancel-add-line" }}
      otherErrors="caller"
      contentClassName="max-w-lg"
    >
      {/* Mode toggle */}
      <div className="flex rounded-md border overflow-hidden w-full">
        <button
          type="button"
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
          type="button"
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
                  <p className="text-sm text-muted-foreground text-center py-6">{t("factory-sales.loadingItems")}</p>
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
                        type="button"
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
          <FormTextField
            control={form.control}
            name="articleCode"
            label={t("factory-sales.articleCode")}
            onValueChange={(articleCode) => setNewLine({ ...newLine, articleCode })}
            inputProps={{ placeholder: "e.g. 101" }}
            testId="input-line-article-code"
          />
          <FormTextField
            control={form.control}
            name="productName"
            label={t("factory-sales.productName")}
            onValueChange={(productName) => setNewLine({ ...newLine, productName })}
            inputProps={{ placeholder: t("factory-sales.eGMixedCotton") }}
            testId="input-line-product-name"
          />
          <div className="grid grid-cols-2 gap-4">
            <FormTextField
              control={form.control}
              name="quantity"
              label={t("factory-sales.quantity")}
              onValueChange={(quantity) => setNewLine({ ...newLine, quantity })}
              inputProps={{ ...QUANTITY_INPUT, onKeyDown: keepNumberStill }}
              testId="input-line-quantity"
            />
            <FormTextField
              control={form.control}
              name="pricePerBale"
              label={t("factory-sales.pricePerBale")}
              onValueChange={(pricePerBale) => setNewLine({ ...newLine, pricePerBale })}
              inputProps={{ ...PRICE_PER_BALE_INPUT, onKeyDown: keepNumberStill }}
              testId="input-line-price"
            />
          </div>
        </>
      )}
    </FormDialog>
  );
}

/** The arrow keys must not change a typed quantity or price. */
function keepNumberStill(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key === "ArrowUp" || event.key === "ArrowDown") event.preventDefault();
}
