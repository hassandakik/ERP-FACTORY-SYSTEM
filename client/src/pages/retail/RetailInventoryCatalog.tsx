import { Archive, ArchiveRestore, ChevronRight, Pencil, Package, Printer, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { RetailPhotoGallery } from "./RetailProductImage";
import { RetailQuickPhotoButton } from "./RetailQuickPhotoButton";
import { RetailInlineSellingPrices } from "./RetailInlineSellingPrices";
import { variantQuantity, visibleVariants } from "./RetailCatalogList";
import { compareRetailSizes, money, type RetailProduct, type RetailVariant } from "./retailInventoryTypes";
import type { useRetailInventoryState } from "./useRetailInventoryState";
import { RetailCatalogColumnFilter } from "./RetailCatalogColumnFilter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText, RetailMessage } from "@/i18n/catalog/retail";

type State = ReturnType<typeof useRetailInventoryState>;

function photoDisabledReason(state: State): string | null {
  if (!state.recordChanges.allowed) return state.recordChanges.reason ?? "Editing is not permitted";
  return state.catalogPending ? "Inventory is updating" : null;
}

function catalogPhotos(product: RetailProduct, variants: RetailVariant[]): string[] {
  // A single visible exact variant uses its own cover; generic product photos
  // remain available in the gallery, as do all matching variant photos.
  const exact = variants.flatMap((variant) => variant.imageUrls);
  return variants.length === 1 ? [...exact, ...product.imageUrls] : [...product.imageUrls, ...exact];
}

function ProductIdentity({
  product,
  variants,
  onOpen,
}: {
  product: RetailProduct;
  variants: RetailVariant[];
  onOpen: () => void;
}) {
  const colors = [...new Set(variants.map((row) => row.color).filter(Boolean))];
  const sizes = [...new Set(variants.map((row) => row.size).filter(Boolean))].sort(compareRetailSizes);
  return (
    <div className="min-w-0 space-y-1">
      <button
        type="button"
        onClick={onOpen}
        title={product.name}
        className="block w-full break-words text-start font-semibold hover:text-primary"
        data-no-translate
      >
        {product.brand.name}
      </button>
      <div className="flex flex-wrap gap-1 text-xs text-muted-foreground" data-no-translate>
        {product.category && <span className="rounded bg-muted px-2 py-1">{product.category}</span>}
        {colors.slice(0, 3).map((color) => (
          <span key={color} className="rounded bg-muted px-2 py-1">
            {color}
          </span>
        ))}
        {colors.length > 3 && <span className="rounded bg-muted px-2 py-1">+{colors.length - 3} colors</span>}
        {sizes.slice(0, 4).map((size) => (
          <span key={size} className="rounded bg-muted px-2 py-1">
            {size}
          </span>
        ))}
        {sizes.length > 4 && <span className="rounded bg-muted px-2 py-1">+{sizes.length - 4} sizes</span>}
      </div>
    </div>
  );
}

function CatalogItem({ product, state, view }: { product: RetailProduct; state: State; view: "grid" | "table" }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const rows = visibleVariants(product, state.catalogFilters);
  const ids = rows.map((row) => row.id);
  const qty = rows.reduce((sum, row) => sum + variantQuantity(row, state.locationId), 0);
  const prices = rows.map((row) => row.sellingPrice);
  const min = prices.length ? Math.min(...prices) : 0;
  const max = prices.length ? Math.max(...prices) : 0;
  const price = prices.length ? "$" + money(min) + (max !== min ? " – $" + money(max) : "") : "—";
  const images = catalogPhotos(product, rows);
  const low = rows.some((row) => {
    const quantities = state.locationId ? [variantQuantity(row, state.locationId)] : row.stocks.map((s) => s.quantity);
    return quantities.some((n) => n > 0 && n <= row.lowStockThreshold);
  });
  const locations = [
    ...new Set(
      rows.flatMap((row) =>
        row.stocks
          .filter((s) => s.quantity > 0 && (!state.locationId || String(s.locationId) === state.locationId))
          .map((s) => s.locationName)
      )
    ),
  ].sort((a, b) => a.localeCompare(b));
  const open = () => state.navigate(`/retail/products/${product.id}`);
  return (
    <article
      className={cn(
        "min-w-0 overflow-hidden rounded-xl border bg-card",
        view === "table" && "flex flex-row items-start gap-2 p-3 sm:items-center"
      )}
      data-testid="retail-catalog-item"
    >
      <div
        className={cn(
          "relative min-w-0",
          view === "grid" ? "aspect-[16/10] isolate overflow-hidden" : "w-16 shrink-0 self-start sm:w-24"
        )}
      >
        <RetailPhotoGallery
          images={images}
          title={product.name}
          className="h-full w-full rounded-none"
          imageClassName={cn(
            "h-full w-full object-contain object-center",
            view === "grid" ? "aspect-[16/10]" : "aspect-square rounded-lg"
          )}
        />
        <div className="absolute start-2 top-2 z-20 rounded-md bg-background/95 p-1.5">
          <Checkbox
            aria-label={t("retail.retailInventoryCatalog.selectVariantsOf", { name: String(product.name) })}
            checked={ids.length > 0 && ids.every((id) => state.selected.has(id))}
            disabled={!ids.length || state.catalogPending}
            onCheckedChange={(checked) => state.toggleVariants(ids, checked === true)}
          />
        </div>
        {view === "grid" && (
          <RetailQuickPhotoButton product={product} variants={rows} disabledReason={photoDisabledReason(state)} />
        )}
      </div>
      <div className={cn("min-w-0 flex-1 space-y-2", view === "grid" && "p-3 sm:p-4")}>
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <ProductIdentity product={product} variants={rows} onOpen={open} />
          </div>
          <span
            className={cn(
              "shrink-0 rounded-full px-2 py-1 text-xs font-semibold",
              !product.active
                ? "bg-muted text-muted-foreground"
                : qty <= 0
                  ? "bg-red-500/10 text-red-600 dark:text-red-400"
                  : low
                    ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                    : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
            )}
          >
            {!product.active ? "Archived" : qty <= 0 ? "Out of stock" : low ? "Low stock" : "In stock"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {state.recordChanges.allowed ? (
            <RetailInlineSellingPrices product={product} variants={rows} companyKey={state.companyKey} />
          ) : (
            <span className="font-semibold tabular-nums">{price}</span>
          )}
          <span className="flex items-center gap-1 text-muted-foreground">
            <Package className="h-4 w-4" />
            {tNode("retail.retailInventoryCatalog.units", { qty: qty.toLocaleString() })}
          </span>
          <span className="text-xs text-muted-foreground">
            {tNode("retail.retailInventoryCatalog.variants", { count: rows.length })}
          </span>
        </div>
        {locations.length > 0 && (
          <p className="break-words text-xs text-muted-foreground" data-no-translate>
            {locations.join(" · ")}
          </p>
        )}
        <Button
          variant="outline"
          className="h-10 w-full gap-2"
          disabled={!ids.length || state.catalogPending}
          onClick={() => state.reprintProductLabels(product)}
        >
          <Printer className="h-4 w-4 shrink-0" /> {t("retail.retailInventoryCatalog.reprintLabel")}
        </Button>
        <div className="flex flex-wrap items-center gap-1 border-t pt-2">
          <Button variant="ghost" className="h-10 min-w-0 flex-1 justify-start gap-1 px-1 text-primary" onClick={open}>
            <Tag className="h-4 w-4 shrink-0" /> {t("retail.retailInventoryCatalog.details")}{" "}
            <ChevronRight className="ms-auto h-4 w-4 shrink-0 rtl:-scale-x-100" />
          </Button>
          {view === "table" && (
            <RetailQuickPhotoButton
              product={product}
              variants={rows}
              disabledReason={photoDisabledReason(state)}
              placement="inline"
              className="h-10 w-10"
            />
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-10 w-10 shrink-0"
            disabled={!state.recordChanges.allowed}
            aria-label={t("retail.retailInventoryCatalog.editProduct")}
            title={state.recordChanges.reason ?? "Edit product"}
            onClick={() => state.openEditor(product)}
          >
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-10 w-10 shrink-0"
            disabled={!state.recordChanges.allowed}
            aria-label={product.active ? "Archive product" : "Restore product"}
            title={state.recordChanges.reason ?? (product.active ? "Archive product" : "Restore product")}
            onClick={() => void state.setProductActive(product, !product.active)}
          >
            {product.active ? <Archive className="h-4 w-4" /> : <ArchiveRestore className="h-4 w-4" />}
          </Button>
        </div>
      </div>
    </article>
  );
}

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

function catalogColumns(state: State): DataTableColumn<CatalogRow>[] {
  return [
    {
      id: "select",
      header: "Select",
      phone: "actions",
      cell: ({ product, ids }) => (
        <Checkbox
          aria-label={retailText("retail.retailInventoryCatalog.selectVariantsOf", { name: String(product.name) })}
          checked={ids.length > 0 && ids.every((id) => state.selected.has(id))}
          disabled={!ids.length || state.catalogPending}
          onCheckedChange={(checked) => state.toggleVariants(ids, checked === true)}
        />
      ),
    },
    {
      id: "product",
      header: <RetailCatalogColumnFilter state={state} field="product" surface="desktop" />,
      label: "Product",
      cell: ({ product, variants }) => (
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
      ),
    },
    {
      id: "variants",
      header: <RetailCatalogColumnFilter state={state} field="variants" surface="desktop" />,
      label: "Variants",
      className: "tabular-nums",
      cell: ({ variants }) => variants.length,
    },
    {
      id: "price",
      header: "Selling price",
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
      label: "Units",
      className: ({ qty }) =>
        cn("font-medium tabular-nums", qty <= 0 ? "text-destructive" : "text-emerald-600 dark:text-emerald-400"),
      cell: ({ qty }) => qty.toLocaleString(),
    },
    {
      id: "location",
      header: <RetailCatalogColumnFilter state={state} field="location" surface="desktop" />,
      label: "Location",
      className: "max-w-40 break-words text-xs text-muted-foreground",
      cell: ({ locations }) => locations.join(" · ") || "—",
    },
    {
      id: "actions",
      header: "Actions",
      align: "end",
      phone: "actions",
      cell: ({ product, variants, ids }) => (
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
            title={state.recordChanges.reason ?? "Edit product"}
            disabled={!state.recordChanges.allowed}
            onClick={() => state.openEditor(product)}
          >
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={product.active ? "Archive product" : "Restore product"}
            disabled={!state.recordChanges.allowed}
            onClick={() => void state.setProductActive(product, !product.active)}
          >
            {product.active ? <Archive className="h-4 w-4" /> : <ArchiveRestore className="h-4 w-4" />}
          </Button>
        </div>
      ),
    },
  ];
}

function CatalogTable({ state }: { state: State }) {
  // Phones and tablets use the CatalogItem list; this table is the desktop view only.
  return (
    <div data-retail-price-editor-scope className="min-w-0">
      <DataTable
        scrollLabel="Product inventory table"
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

export function RetailInventoryCatalog({ state, view }: { state: State; view: "grid" | "table" }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const page = state.catalogPage?.page ?? state.page;
  const totalPages = state.catalogPage?.totalPages ?? 0;
  const selectionDisabled =
    state.catalogPending || state.catalogFailed || state.bulkSelecting || !state.products.length;
  return (
    <section
      className="space-y-3"
      aria-label={t("retail.retailInventoryCatalog.inventoryResults")}
      aria-busy={state.catalogPending}
    >
      <div
        className="flex flex-wrap gap-1 lg:hidden"
        aria-label={t("retail.retailInventoryCatalog.productInventoryColumnFilters")}
      >
        {(["product", "variants", "units", "location"] as const).map((field) => (
          <RetailCatalogColumnFilter key={field} state={state} field={field} surface="mobile" />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{t("retail.retailInventoryCatalog.products")}</h2>
        <details className="max-w-full rounded-lg border bg-card px-3 py-2">
          <summary className="cursor-pointer text-sm font-medium">
            {tNode("retail.retailInventoryCatalog.bulkActionsSelected", { size: state.selected.size })}
          </summary>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={selectionDisabled}
              onClick={() =>
                state.toggleVariants(
                  state.products.flatMap((p) => visibleVariants(p, state.catalogFilters).map((v) => v.id)),
                  true
                )
              }
            >
              {t("retail.retailInventoryCatalog.selectCurrentPage")}
            </Button>
            <Button variant="outline" disabled={selectionDisabled} onClick={() => void state.selectAllMatching()}>
              {state.bulkSelecting ? "Selecting…" : "Select all matching"}
            </Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {t("retail.retailInventoryCatalog.printUpTo500SelectedVariants")}
          </p>
        </details>
      </div>
      {state.recordChanges.allowed && (
        <p className="text-xs text-muted-foreground">
          {t("retail.retailInventoryCatalog.editSellingPricesDirectlyMoveBetween")}
        </p>
      )}
      {state.catalogFailed ? (
        <div role="alert" className="rounded-xl border p-6 text-sm text-destructive">
          {t("retail.retailInventoryCatalog.couldNotLoadProducts")}{" "}
          <Button variant="outline" onClick={state.refreshInventory}>
            {t("retail.retailInventoryCatalog.retry")}
          </Button>
        </div>
      ) : state.catalogPending && !state.products.length ? (
        <div role="status" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="h-48 animate-pulse rounded-xl border bg-muted/40" />
          ))}
          <span className="sr-only">{t("retail.retailInventoryCatalog.loadingProducts")}</span>
        </div>
      ) : !state.products.length ? (
        <div className="rounded-xl border border-dashed p-8 text-center">
          <Package className="mx-auto mb-2 h-7 w-7 text-muted-foreground" />
          <h3 className="font-semibold">{t("retail.retailInventoryCatalog.noMatchingProducts")}</h3>
          <p className="text-sm text-muted-foreground">
            {t("retail.retailInventoryCatalog.changeOrClearYourFiltersOr")}
          </p>
        </div>
      ) : (
        <>
          {view === "table" && (
            <div className="hidden lg:block">
              <CatalogTable state={state} />
            </div>
          )}
          <div
            data-retail-price-editor-scope
            className={
              view === "grid"
                ? "grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
                : "grid gap-2 lg:hidden"
            }
          >
            {state.products.map((product) => (
              <CatalogItem key={product.id} product={product} state={state} view={view} />
            ))}
          </div>
        </>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
        <span className="text-xs text-muted-foreground">
          {totalPages ? `Page ${page} of ${totalPages}` : "No pages"}
        </span>
        <div className="flex gap-2">
          <Button
            variant="outline"
            disabled={state.catalogPending || page <= 1}
            onClick={() => state.setPage(page - 1)}
          >
            {t("retail.retailInventoryCatalog.previous")}
          </Button>
          <Button
            variant="outline"
            disabled={state.catalogPending || page >= totalPages}
            onClick={() => state.setPage(page + 1)}
          >
            {t("retail.retailInventoryCatalog.next")}
          </Button>
        </div>
      </div>
    </section>
  );
}
