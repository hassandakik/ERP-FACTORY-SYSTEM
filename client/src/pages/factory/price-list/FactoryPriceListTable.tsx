// Extracted from ./FactoryPriceList.tsx
import { NumericInput } from "@/components/ui/numeric-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Check, X, Pencil, RefreshCw } from "lucide-react";
import { useFactoryPriceListState } from "./useFactoryPriceListState";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { activationProps } from "@/lib/keyboardActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { cn } from "@/lib/utils";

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
  const cards = useErpPhoneLayout();
  type Product = (typeof filteredProducts)[number];
  const wideOnly = "hidden sm:table-cell";
  const columns: DataTableColumn<Product>[] = [
    {
      id: "articleCode",
      header: t("factory-sales.articleCode"),
      phone: "hidden",
      headerClassName: wideOnly,
      className: `font-mono text-sm ${wideOnly}`,
      cellProps: (product) => ({ "data-testid": `text-article-code-${product.id}` }),
      cell: (product) => product.articleCode || product.code || "—",
    },
    {
      id: "product",
      header: t("factory-sales.product"),
      phone: "title",
      className: "font-medium",
      cellProps: (product) => ({ "data-testid": `text-product-name-${product.id}` }),
      cell: (product) => (
        <>
          <div>{mhd.nameFor(product.articleCode, product.name)}</div>
          {/* Small screens leave the other columns out, so the name carries them. */}
          <ProductBadges product={product} categoryMap={categoryMap} always={cards} />
        </>
      ),
    },
    {
      id: "category",
      header: t("factory-sales.category"),
      phone: "hidden",
      headerClassName: wideOnly,
      className: wideOnly,
      cell: (product) =>
        product.categoryId ? (
          <Badge variant="outline">{categoryMap.get(product.categoryId) || "—"}</Badge>
        ) : (
          <span className="text-muted-foreground text-sm">—</span>
        ),
    },
    {
      id: "kgPerBale",
      header: t("factory-sales.kgBale3"),
      phone: "hidden",
      align: "end",
      headerClassName: wideOnly,
      className: `font-mono text-sm text-muted-foreground ${wideOnly}`,
      cell: (product) =>
        product.weightPerBaleKg
          ? t("factory-sales.kg14", { weightPerBaleKg: String(parseFloat(product.weightPerBaleKg).toFixed(1)) })
          : "—",
    },
    {
      id: "sellPrice",
      header: t("factory-sales.sellPrice"),
      align: "end",
      cell: (product) =>
        editingCell?.productId === product.id && editingCell.field === "sellingPrice" ? (
          <ActivePriceInput
            productId={product.id}
            variant="selling"
            editingCell={editingCell}
            {...{ inputRef, setEditingCell, handleKeyDown, handleSave, updatePriceMutation }}
          />
        ) : (
          <SellingPrice product={product} canEdit={recordChanges.allowed} onEdit={handleStartEdit} />
        ),
    },
  ];
  return (
    <DataTable
      columns={columns}
      rows={filteredProducts}
      rowKey={(product) => product.id}
      rowProps={(product) => ({ "data-testid": `row-product-${product.id}` })}
    />
  );
}

type PriceListState = ReturnType<typeof useFactoryPriceListState>;
type PriceListProduct = PriceListState["filteredProducts"][number];

function ProductBadges({
  product,
  categoryMap,
  always,
}: {
  product: PriceListProduct;
  categoryMap: PriceListState["categoryMap"];
  always: boolean;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5 mt-0.5", !always && "sm:hidden")}>
      {(product.articleCode || product.code) && (
        <span className="font-mono text-xs text-muted-foreground">{product.articleCode || product.code}</span>
      )}
      {product.categoryId && (
        <Badge variant="outline" className="text-xs">
          {categoryMap.get(product.categoryId) || "—"}
        </Badge>
      )}
      {product.weightPerBaleKg && (
        <span className="text-xs text-muted-foreground">{parseFloat(product.weightPerBaleKg).toFixed(1)} kg/bale</span>
      )}
    </div>
  );
}

function SellingPrice({
  product,
  canEdit,
  onEdit,
}: {
  product: PriceListProduct;
  canEdit: boolean;
  onEdit: PriceListState["handleStartEdit"];
}) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  const sellingPrice = parseFloat(product.sellingPrice || "0");
  return (
    <div
      className={`flex items-center justify-end gap-2 group rounded-md px-2 py-1 ${canEdit ? "cursor-pointer hover-elevate" : ""}`}
      {...activationProps(() => onEdit(product, "sellingPrice"))}
      data-testid={`cell-selling-price-${product.id}`}
    >
      <span className={`font-mono font-medium ${sellingPrice > 0 ? "" : "text-muted-foreground"}`}>
        {sellingPrice > 0 ? formatDisplayUsd(sellingPrice, 2) : "—"}
      </span>
      {canEdit && (
        <Pencil className="h-3 w-3 text-muted-foreground opacity-60 md:opacity-0 md:group-hover:opacity-100 touch:opacity-100" />
      )}
    </div>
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
