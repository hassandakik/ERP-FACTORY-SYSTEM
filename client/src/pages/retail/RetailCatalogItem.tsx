import { InventoryDisclosure } from "./InventoryDisclosure";
import { MoreHorizontal, Archive, ArchiveRestore, ChevronRight, Pencil, Package, Printer, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { formatNumber } from "@/lib/format";

type CatalogView = "grid" | "table";

function catalogItemSummary(product: RetailProduct, state: State) {
  const rows = visibleVariants(product, state.catalogFilters);
  const ids = rows.map((row) => row.id);
  const qty = rows.reduce((sum, row) => sum + variantQuantity(row, state.locationId), 0);
  const prices = rows.map((row) => row.sellingPrice);
  const min = prices.length ? Math.min(...prices) : 0;
  const max = prices.length ? Math.max(...prices) : 0;
  const price = prices.length ? "$" + money(min) + (max !== min ? " – $" + money(max) : "") : "—";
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
  return { rows, ids, qty, price, low, locations };
}

function CatalogItemMedia({
  product,
  rows,
  ids,
  state,
  view,
}: {
  product: RetailProduct;
  rows: RetailVariant[];
  ids: number[];
  state: State;
  view: CatalogView;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div
      className={cn(
        "relative min-w-0",
        view === "grid"
          ? "aspect-[16/9] isolate overflow-hidden rounded-t-xl bg-muted"
          : "w-16 shrink-0 self-start sm:w-24"
      )}
    >
      <RetailPhotoGallery
        images={catalogPhotos(product, rows)}
        title={product.name}
        className="h-full w-full rounded-none"
        imageClassName={cn(
          "h-full w-full object-contain object-center",
          view === "grid" ? "aspect-[16/9]" : "aspect-square rounded-lg"
        )}
      />
      <div className="absolute start-2 top-2 z-20 rounded-md bg-background/95 p-1.5 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 touch:opacity-100 has-[[data-state=checked]]:opacity-100">
        <Checkbox
          aria-label={t("retail.retailInventoryCatalog.selectVariantsOf", { name: product.name })}
          checked={ids.length > 0 && ids.every((id) => state.selected.has(id))}
          disabled={!ids.length || state.catalogPending}
          onCheckedChange={(checked) => state.toggleVariants(ids, checked === true)}
        />
      </div>
      {view === "grid" && (
        <div className="absolute bottom-14 start-12 z-20 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 touch:opacity-100">
          <RetailQuickPhotoButton product={product} variants={rows} disabledReason={photoDisabledReason(state)} />
        </div>
      )}
    </div>
  );
}

function CatalogStockBadge({ active, qty, low }: { active: boolean; qty: number; low: boolean }) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <span
      className={cn(
        "shrink-0 rounded-md px-2 py-1 text-xs font-semibold",
        !active
          ? "bg-muted text-muted-foreground"
          : qty <= 0
            ? "bg-destructive-soft text-destructive-soft-foreground"
            : low
              ? "bg-warning-soft text-warning-soft-foreground"
              : "bg-success-soft text-success-soft-foreground"
      )}
    >
      <span>
        {!active
          ? t("retail.archived")
          : qty <= 0
            ? t("retail.outOfStock")
            : low
              ? t("retail.lowStock")
              : t("retail.inStock")}
      </span>{" "}
      · {formatNumber(qty)}
    </span>
  );
}

function CatalogItemActions({
  product,
  rows,
  state,
  view,
  onOpen,
}: {
  product: RetailProduct;
  rows: RetailVariant[];
  state: State;
  view: CatalogView;
  onOpen: () => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div className="flex flex-wrap items-center gap-1 border-t pt-2">
      <Button variant="ghost" className="min-w-0 flex-1 justify-start gap-1 px-1 text-primary" onClick={onOpen}>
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
        title={state.recordChanges.reason ?? t("retail.editProduct")}
        onClick={() => state.openEditor(product)}
      >
        <Pencil className="h-4 w-4" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="h-10 w-10 shrink-0"
        disabled={!state.recordChanges.allowed}
        aria-label={product.active ? t("retail.archiveProduct") : t("retail.restoreProduct")}
        title={state.recordChanges.reason ?? (product.active ? t("retail.archiveProduct") : t("retail.restoreProduct"))}
        onClick={() => void state.setProductActive(product, !product.active)}
      >
        {product.active ? <Archive className="h-4 w-4" /> : <ArchiveRestore className="h-4 w-4" />}
      </Button>
    </div>
  );
}

export function CatalogItem({ product, state, view }: { product: RetailProduct; state: State; view: CatalogView }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);
  const { rows, ids, qty, price, low, locations } = catalogItemSummary(product, state);
  const open = () => state.navigate(`/retail/products/${product.id}`);
  return (
    <article
      className={cn(
        "group relative min-w-0 rounded-2xl border bg-card shadow-sm transition-shadow hover:shadow-md has-[details[open]]:z-20",
        view === "table" && "flex flex-row items-start gap-2 p-3 sm:items-center"
      )}
      data-testid="retail-catalog-item"
    >
      <CatalogItemMedia product={product} rows={rows} ids={ids} state={state} view={view} />
      <div className="min-w-0 flex-1 p-3">
        <button
          type="button"
          onClick={open}
          title={product.name}
          className="block w-full truncate text-start text-lg font-semibold hover:text-primary"
          data-no-translate
        >
          {product.name}
        </button>
        <p className="truncate text-xs text-muted-foreground">
          {t("retail.sku")} · {(rows.length === 1 && rows[0].sku) || product.code}
        </p>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-1">
          <span className="text-xl font-bold tabular-nums">{price}</span>
          <CatalogStockBadge active={product.active} qty={qty} low={low} />
        </div>
      </div>
      <InventoryDisclosure overlay label={t("retail.actions")} icon={MoreHorizontal}>
        <div className="space-y-2" data-retail-price-editor-scope>
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <ProductIdentity product={product} variants={rows} onOpen={open} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            {state.recordChanges.allowed ? (
              <RetailInlineSellingPrices product={product} variants={rows} companyKey={state.companyKey} />
            ) : null}
            <span className="flex items-center gap-1 text-muted-foreground">
              <Package className="h-4 w-4" />
              {tNode("retail.retailInventoryCatalog.units", { qty: formatNumber(qty) })}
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
            className="w-full gap-2"
            disabled={!ids.length || state.catalogPending}
            onClick={() => state.reprintProductLabels(product)}
          >
            <Printer className="h-4 w-4 shrink-0" /> {t("retail.retailInventoryCatalog.reprintLabel")}
          </Button>
          <CatalogItemActions product={product} rows={rows} state={state} view={view} onOpen={open} />
        </div>
      </InventoryDisclosure>
    </article>
  );
}
