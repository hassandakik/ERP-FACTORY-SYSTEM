import { Archive, ArchiveRestore, Pencil, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { RetailPhotoGallery } from "./RetailProductImage";
import { RetailQuickPhotoButton } from "./RetailQuickPhotoButton";
import { RetailInlineSellingPrices } from "./RetailInlineSellingPrices";
import { variantQuantity, visibleVariants } from "./RetailCatalogList";
import { money, type RetailProduct, type RetailVariant } from "./retailInventoryTypes";
import {
  catalogPhotos,
  photoDisabledReason,
  ProductIdentity,
  type RetailCatalogState as State,
} from "./RetailCatalogItemParts";
import { RetailCatalogColumnFilter } from "./RetailCatalogColumnFilter";
import { retailText, RetailMessage, retailCatalog } from "@/i18n/catalog/retail";
import { formatNumber } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";

type CatalogRow = ReturnType<typeof catalogRow>;

function catalogRow(product: RetailProduct, state: State) {
  const variants = visibleVariants(product, state.catalogFilters);
  const ids = variants.map((variant) => variant.id);
  const qty = variants.reduce((sum, variant) => sum + variantQuantity(variant, state.locationId), 0);
  const prices = variants.map((variant) => variant.sellingPrice);
  const min = prices.length ? Math.min(...prices) : 0;
  const max = prices.length ? Math.max(...prices) : 0;
  const locations = [
    ...new Set(
      variants.flatMap((variant) =>
        variant.stocks
          .filter((stock) => stock.quantity > 0 && (!state.locationId || String(stock.locationId) === state.locationId))
          .map((stock) => stock.locationName)
      )
    ),
  ].sort((a, b) => a.localeCompare(b));
  return { product, variants, ids, qty, prices, min, max, locations };
}

function CatalogRowActions({
  product,
  variants,
  ids,
  state,
}: {
  product: RetailProduct;
  variants: RetailVariant[];
  ids: number[];
  state: State;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      <Button
        variant="outline"
        size="sm"
        className="gap-1"
        disabled={!ids.length || state.catalogPending}
        onClick={() => state.reprintProductLabels(product)}
      >
        <Printer className="h-4 w-4" /> <RetailMessage k="retail.retailInventoryCatalog.reprintLabel" />
      </Button>
      <Button variant="ghost" size="sm" onClick={() => state.navigate(`/retail/products/${product.id}`)}>
        <RetailMessage k="retail.retailInventoryCatalog.details" />
      </Button>
      <RetailQuickPhotoButton
        product={product}
        variants={variants}
        disabledReason={photoDisabledReason(state)}
        placement="inline"
      />
      <Button
        variant="ghost"
        size="icon"
        aria-label={retailText("retail.retailInventoryCatalog.editProduct")}
        title={state.recordChanges.reason ?? t("retail.editProduct")}
        disabled={!state.recordChanges.allowed}
        onClick={() => state.openEditor(product)}
      >
        <Pencil className="h-4 w-4" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={product.active ? t("retail.archiveProduct") : t("retail.restoreProduct")}
        disabled={!state.recordChanges.allowed}
        onClick={() => void state.setProductActive(product, !product.active)}
      >
        {product.active ? <Archive className="h-4 w-4" /> : <ArchiveRestore className="h-4 w-4" />}
      </Button>
    </div>
  );
}

function CatalogProductCell({
  product,
  variants,
  state,
}: {
  product: RetailProduct;
  variants: RetailVariant[];
  state: State;
}) {
  return (
    <div className="flex items-center gap-3">
      <RetailPhotoGallery
        images={catalogPhotos(product, variants)}
        title={product.name}
        imageClassName="h-12 w-12 rounded-lg object-contain object-center"
      />
      <div className="min-w-0">
        <ProductIdentity
          product={product}
          variants={variants}
          onOpen={() => state.navigate(`/retail/products/${product.id}`)}
        />
        {!product.active && (
          <p className="text-xs text-muted-foreground">
            <RetailMessage k="retail.retailInventoryCatalog.archived" />
          </p>
        )}
      </div>
    </div>
  );
}

function catalogColumns(state: State): DataTableColumn<CatalogRow>[] {
  return [
    {
      id: "select",
      header: retailText("retail.select"),
      phone: "actions",
      cell: ({ product, ids }) => (
        <Checkbox
          aria-label={retailText("retail.retailInventoryCatalog.selectVariantsOf", { name: product.name })}
          checked={ids.length > 0 && ids.every((id) => state.selected.has(id))}
          disabled={!ids.length || state.catalogPending}
          onCheckedChange={(checked) => state.toggleVariants(ids, checked === true)}
        />
      ),
    },
    {
      id: "product",
      header: <RetailCatalogColumnFilter state={state} field="product" surface="desktop" />,
      label: retailText("retail.product"),
      cell: ({ product, variants }) => <CatalogProductCell product={product} variants={variants} state={state} />,
    },
    {
      id: "variants",
      header: <RetailCatalogColumnFilter state={state} field="variants" surface="desktop" />,
      label: retailText("retail.variants"),
      className: "tabular-nums",
      cell: ({ variants }) => variants.length,
    },
    {
      id: "price",
      header: (
        <div className="flex flex-wrap gap-1">
          <RetailCatalogColumnFilter state={state} field="minSellingPrice" surface="desktop" />
          <RetailCatalogColumnFilter state={state} field="maxSellingPrice" surface="desktop" />
        </div>
      ),
      label: retailText("retail.sellingPrice"),
      className: "tabular-nums",
      cell: ({ product, variants, prices, min, max }) =>
        state.recordChanges.allowed ? (
          <RetailInlineSellingPrices product={product} variants={variants} companyKey={state.companyKey} />
        ) : prices.length ? (
          "$" + money(min) + (max !== min ? " – $" + money(max) : "")
        ) : (
          "—"
        ),
    },
    {
      id: "units",
      header: <RetailCatalogColumnFilter state={state} field="units" surface="desktop" />,
      label: retailText("retail.units"),
      className: ({ qty }) =>
        cn("font-medium tabular-nums", qty <= 0 ? "text-destructive" : "text-success-soft-foreground"),
      cell: ({ qty }) => formatNumber(qty),
    },
    {
      id: "location",
      header: <RetailCatalogColumnFilter state={state} field="location" surface="desktop" />,
      label: retailText("retail.location"),
      className: "max-w-40 break-words text-xs text-muted-foreground",
      cell: ({ locations }) => locations.join(" · ") || "—",
    },
    {
      id: "actions",
      header: retailText("retail.actions"),
      align: "end",
      phone: "actions",
      cell: ({ product, variants, ids }) => (
        <CatalogRowActions product={product} variants={variants} ids={ids} state={state} />
      ),
    },
  ];
}

export function CatalogTable({ state }: { state: State }) {
  const { t } = useModuleTranslation(retailCatalog);
  // Phones and tablets use the CatalogItem list; this table is the desktop view only.
  return (
    <div data-retail-price-editor-scope className="min-w-0">
      <DataTable
        scrollLabel={t("retail.productInventoryTable")}
        wrapperClassName="rounded-xl bg-card"
        minimumWidth="800px"
        mobileLayout="scroll"
        columns={catalogColumns(state)}
        rows={state.products.map((product) => catalogRow(product, state))}
        rowKey={(row) => row.product.id}
      />
    </div>
  );
}
