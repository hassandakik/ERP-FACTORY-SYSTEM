// Extracted from ./FactoryPriceList.tsx
import { NumericInput } from "@/components/ui/numeric-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Check, X, Pencil, RefreshCw } from "lucide-react";
import { useFactoryPriceListState } from "./useFactoryPriceListState";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { activationProps } from "@/lib/keyboardActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function FactoryPriceListTable({
  categoryMap,
  editingCell,
  filteredProducts,
  handleKeyDown,
  handleSave,
  handleStartEdit,
  inputRef,
  mhd,
  recordChanges,
  setEditingCell,
  updatePriceMutation,
}: Pick<
  ReturnType<typeof useFactoryPriceListState>,
  | "categoryMap"
  | "editingCell"
  | "filteredProducts"
  | "handleKeyDown"
  | "handleSave"
  | "handleStartEdit"
  | "inputRef"
  | "mhd"
  | "recordChanges"
  | "setEditingCell"
  | "updatePriceMutation"
>) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  return (
    <Table mobileLayout="cards">
      <ArticleCodeTableHeader />
      <TableBody>
        {filteredProducts.map((product) => {
          const sellingIsEditing = editingCell?.productId === product.id && editingCell.field === "sellingPrice";
          const sellingPrice = parseFloat(product.sellingPrice || "0");
          const renderBadge = () => (
            <div className="sm:hidden flex flex-wrap items-center gap-1.5 mt-0.5">
              {(product.articleCode || product.code) && (
                <span className="font-mono text-xs text-muted-foreground">{product.articleCode || product.code}</span>
              )}
              {product.categoryId && (
                <Badge variant="outline" className="text-xs">
                  {categoryMap.get(product.categoryId) || "—"}
                </Badge>
              )}
              {product.weightPerBaleKg && (
                <span className="text-xs text-muted-foreground">
                  {parseFloat(product.weightPerBaleKg).toFixed(1)} kg/bale
                </span>
              )}
            </div>
          );
          return (
            <TableRow key={product.id} data-testid={`row-product-${product.id}`}>
              <TableCell
                className="font-mono text-sm hidden sm:table-cell"
                data-testid={`text-article-code-${product.id}`}
              >
                {product.articleCode || product.code || "—"}
              </TableCell>
              <TableCell className="font-medium" data-testid={`text-product-name-${product.id}`}>
                <div>{mhd.nameFor(product.articleCode, product.name)}</div>
                {/* Mobile-only: show article code + category inline */}
                {renderBadge()}
              </TableCell>
              <TableCell className="hidden sm:table-cell">
                {product.categoryId ? (
                  <Badge variant="outline">{categoryMap.get(product.categoryId) || "—"}</Badge>
                ) : (
                  <span className="text-muted-foreground text-sm">—</span>
                )}
              </TableCell>
              <TableCell className="text-end font-mono text-sm text-muted-foreground hidden sm:table-cell">
                {product.weightPerBaleKg
                  ? t("factory-sales.kg14", { weightPerBaleKg: String(parseFloat(product.weightPerBaleKg).toFixed(1)) })
                  : "—"}
              </TableCell>

              {/* Selling Price Cell */}
              <TableCell className="text-end">
                {sellingIsEditing ? (
                  <ActivePriceInput
                    productId={product.id}
                    variant="selling"
                    editingCell={editingCell}
                    {...{ inputRef, setEditingCell, handleKeyDown, handleSave, updatePriceMutation }}
                  />
                ) : (
                  <div
                    className={`flex items-center justify-end gap-2 group rounded-md px-2 py-1 ${recordChanges.allowed ? "cursor-pointer hover-elevate" : ""}`}
                    {...activationProps(() => handleStartEdit(product, "sellingPrice"))}
                    data-testid={`cell-selling-price-${product.id}`}
                  >
                    <span className={`font-mono font-medium ${sellingPrice > 0 ? "" : "text-muted-foreground"}`}>
                      {sellingPrice > 0 ? formatDisplayUsd(sellingPrice, 2) : "—"}
                    </span>
                    {recordChanges.allowed && (
                      <Pencil className="h-3 w-3 text-muted-foreground opacity-60 md:opacity-0 md:group-hover:opacity-100 touch:opacity-100" />
                    )}
                  </div>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function ArticleCodeTableHeader() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <TableHeader className="sticky top-0 z-30 bg-background">
      <TableRow>
        <TableHead className="hidden sm:table-cell">{t("factory-sales.articleCode")}</TableHead>
        <TableHead>{t("factory-sales.product")}</TableHead>
        <TableHead className="hidden sm:table-cell">{t("factory-sales.category")}</TableHead>
        <TableHead className="text-end hidden sm:table-cell">{t("factory-sales.kgBale3")}</TableHead>
        <TableHead className="text-end">{t("factory-sales.sellPrice")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}

function ActivePriceInput({
  productId,
  variant,
  editingCell,
  inputRef,
  setEditingCell,
  handleKeyDown,
  handleSave,
  updatePriceMutation,
}: Pick<
  ReturnType<typeof useFactoryPriceListState>,
  "inputRef" | "setEditingCell" | "handleKeyDown" | "handleSave" | "updatePriceMutation"
> & {
  productId: ReturnType<typeof useFactoryPriceListState>["filteredProducts"][number]["id"];
  variant: "selling" | "production";
  editingCell: NonNullable<ReturnType<typeof useFactoryPriceListState>["editingCell"]>;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex items-center justify-end gap-1">
      <span className="text-xs text-muted-foreground">USD</span>
      <NumericInput
        ref={inputRef}
        min="0"
        step="0.01"
        value={editingCell.value}
        onChange={(e) => setEditingCell({ ...editingCell, value: e.target.value })}
        onKeyDown={handleKeyDown}
        disabled={updatePriceMutation.isPending}
        className="w-24 text-end font-mono"
        aria-label={t("factory-sales.sellingPriceForProduct", { productId: String(productId) })}
        data-testid={`input-${variant}-price-${productId}`}
      />
      <Button
        aria-label={t("factory-sales.save")}
        size="icon"
        variant="ghost"
        onClick={() => handleSave()}
        disabled={updatePriceMutation.isPending}
        data-testid={`button-save-${variant}-${productId}`}
      >
        {updatePriceMutation.isPending ? (
          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Check className="h-3.5 w-3.5 text-success-soft-foreground" />
        )}
      </Button>
      <Button
        aria-label={t("factory-sales.cancel")}
        size="icon"
        variant="ghost"
        onClick={() => setEditingCell(null)}
        data-testid={`button-cancel-${variant}-${productId}`}
      >
        <X className="h-3.5 w-3.5 text-destructive" />
      </Button>
    </div>
  );
}
