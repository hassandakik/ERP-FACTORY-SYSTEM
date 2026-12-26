import { normalizeSearchText } from "@shared/searchNormalization";
import { Archive, ArchiveRestore, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { RetailVariantRow } from "./RetailCatalogVariantRow";
import {
  sortRetailVariants,
  type RetailPhotoStatus,
  type RetailPriceStatus,
  type RetailProduct,
  type RetailVariant,
} from "./retailInventoryTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

export type RetailVariantAction = "print" | "archive" | "restore" | "delete";

export interface RetailCatalogFilters {
  color: string;
  size: string;
  locationId: string;
  stockStatus: string;
  showArchived: boolean;
  photoStatus?: RetailPhotoStatus;
  priceStatus?: RetailPriceStatus;
  search?: string;
}

const norm = (value: string) => value.trim().toLowerCase();

/** Quantity that matters for the current view: at the filtered location, or across all locations. */
export function variantQuantity(variant: RetailVariant, locationId: string): number {
  if (!locationId) return variant.quantity;
  return variant.stocks.find((stock) => stock.locationId === Number(locationId))?.quantity ?? 0;
}

function matchesStockStatus(quantity: number, stockStatus: string, lowThreshold: number): boolean {
  if (stockStatus === "in" && quantity <= 0) return false;
  if (stockStatus === "out" && quantity > 0) return false;
  if (stockStatus === "low" && !(quantity > 0 && quantity <= lowThreshold)) return false;
  return true;
}

/** Variant rows that match the active filters (a style may match while only some sizes do). */
export function visibleVariants(product: RetailProduct, filters: RetailCatalogFilters): RetailVariant[] {
  return sortRetailVariants(
    product.variants.filter((variant) => {
      if (!filters.showArchived && (!variant.active || !product.active)) return false;
      const search = filters.search?.trim().toLowerCase();
      if (search) {
        const compact = normalizeSearchText(search);
        const matches = (text: string) =>
          text.toLowerCase().includes(search) ||
          (!!compact &&
            text
              .toLowerCase()
              .replace(/[^\p{L}\p{N}]+/gu, "")
              .includes(compact));
        if (
          !matches([product.code, product.name, product.brand.name].join(" ")) &&
          !matches([variant.color, variant.size, variant.barcode, variant.sku ?? ""].join(" "))
        )
          return false;
      }
      if (filters.color && norm(variant.color) !== norm(filters.color)) return false;
      if (filters.size && norm(variant.size) !== norm(filters.size)) return false;
      if (filters.priceStatus === "priced" && !(variant.sellingPrice > 0)) return false;
      if (filters.priceStatus === "unpriced" && variant.sellingPrice > 0) return false;
      // The row gallery uses exact-variant photos and shared style photos, never sibling photos.
      const hasPhoto = [...(product.imageUrls ?? []), ...(variant.imageUrls ?? [])].some((url) => Boolean(url.trim()));
      return filterByPhotoStatus(filters, hasPhoto, variant);
    })
  );
}

/** Consecutive products of the same brand, in their given order. */
function groupProductsByBrand(products: RetailProduct[]): Array<{ brand: string; products: RetailProduct[] }> {
  const groups: Array<{ brand: string; products: RetailProduct[] }> = [];
  for (const product of products) {
    const last = groups[groups.length - 1];
    if (last && last.brand === product.brand.name) last.products.push(product);
    else groups.push({ brand: product.brand.name, products: [product] });
  }
  return groups;
}

interface RetailCatalogListProps {
  products: RetailProduct[];
  filters: RetailCatalogFilters;
  selected: Set<number>;
  onToggle: (variantId: number) => void;
  onToggleProduct: (variantIds: number[], select: boolean) => void;
  onOpenProduct: (product: RetailProduct) => void;
  onEdit: (product: RetailProduct) => void;
  onArchiveProduct: (product: RetailProduct, active: boolean) => void;
  onVariantAction: (action: RetailVariantAction, product: RetailProduct, variant: RetailVariant) => void;
  showBrandHeadings?: boolean;
  /** When set, the role cannot edit or archive existing products; those buttons are disabled with this reason. */
  changeDisabledReason?: string | null;
}

type StyleCardProps = Omit<RetailCatalogListProps, "products" | "showBrandHeadings" | "changeDisabledReason"> & {
  product: RetailProduct;
  changeDisabledReason: string | null;
};

function RetailStyleHeader({
  product,
  styleQuantity,
  onOpenProduct,
  onEdit,
  onArchiveProduct,
  changeDisabledReason,
}: Pick<StyleCardProps, "product" | "onOpenProduct" | "onEdit" | "onArchiveProduct" | "changeDisabledReason"> & {
  styleQuantity: number;
}) {
  const { t } = useModuleTranslation(retailCatalog);

  return (
    <div className="flex items-start gap-3 rounded-xl border border-border/50 bg-muted/20 p-3 sm:p-4">
      <div className="min-w-0 flex-1">
        <button
          type="button"
          className="block max-w-full truncate text-start text-lg font-semibold tracking-tight hover:text-primary hover:underline"
          onClick={() => onOpenProduct(product)}
          data-no-translate
        >
          {product.name}
        </button>
        <div className="mt-0.5 text-sm text-muted-foreground" data-no-translate>
          {[product.category, product.availableColors.join(", ")].filter(Boolean).join(" · ")}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground" data-i18n-ui>
            {t("retail.retailCatalogList.inStock")}
          </span>{" "}
          <strong>{styleQuantity}</strong>
          {!product.active && (
            <span className="ms-2 rounded-sm bg-muted px-1.5 py-0.5 text-xs" data-i18n-ui>
              {t("retail.retailCatalogList.archived")}
            </span>
          )}
        </div>
      </div>
      <div className="flex shrink-0 gap-1 rounded-lg border border-border/60 bg-background/50 p-1">
        <Button
          size="icon"
          variant="ghost"
          aria-label={changeDisabledReason ?? t("retail.edit")}
          title={changeDisabledReason ?? t("retail.edit")}
          disabled={!!changeDisabledReason}
          onClick={() => onEdit(product)}
        >
          <Pencil className="h-4 w-4" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          aria-label={changeDisabledReason ?? (product.active ? t("retail.archiveStyle") : t("retail.restoreStyle"))}
          title={changeDisabledReason ?? (product.active ? t("retail.archiveStyle") : t("retail.restoreStyle"))}
          disabled={!!changeDisabledReason}
          onClick={() => onArchiveProduct(product, !product.active)}
        >
          {product.active ? <Archive className="h-4 w-4" /> : <ArchiveRestore className="h-4 w-4" />}
        </Button>
      </div>
    </div>
  );
}

function RetailStyleCard({
  product,
  filters,
  selected,
  onToggle,
  onToggleProduct,
  onOpenProduct,
  onEdit,
  onArchiveProduct,
  onVariantAction,
  changeDisabledReason,
}: StyleCardProps) {
  const { t } = useModuleTranslation(retailCatalog);

  const rows = visibleVariants(product, filters);
  const rowIds = rows.map((variant) => variant.id);
  const allSelected = rowIds.length > 0 && rowIds.every((id) => selected.has(id));
  const styleQuantity = rows.reduce((sum, variant) => sum + variantQuantity(variant, filters.locationId), 0);
  return (
    <Card
      className={cn(
        "overflow-hidden rounded-2xl border-border/70 bg-card/70 shadow-sm transition-colors hover:border-primary/35",
        !product.active && "opacity-70"
      )}
      data-testid="style-card"
    >
      <CardContent className="space-y-4 p-3 sm:p-5">
        <RetailStyleHeader
          product={product}
          styleQuantity={styleQuantity}
          onOpenProduct={onOpenProduct}
          onEdit={onEdit}
          onArchiveProduct={onArchiveProduct}
          changeDisabledReason={changeDisabledReason}
        />

        {rows.length > 0 && (
          <div className="space-y-3">
            <label className="flex items-center gap-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
              <Checkbox checked={allSelected} onCheckedChange={(value) => onToggleProduct(rowIds, value === true)} />
              <span>{t("retail.retailCatalogList.selectAllSizes")}</span>
            </label>
            {rows.map((variant) => (
              <RetailVariantRow
                key={variant.id}
                product={product}
                variant={variant}
                quantity={variantQuantity(variant, filters.locationId)}
                locationId={filters.locationId}
                selected={selected.has(variant.id)}
                onToggle={onToggle}
                onVariantAction={onVariantAction}
                changeDisabledReason={changeDisabledReason}
              />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function RetailCatalogList({
  products,
  showBrandHeadings = true,
  changeDisabledReason = null,
  ...cardProps
}: RetailCatalogListProps) {
  const groups = groupProductsByBrand(products);

  return (
    <div className="space-y-5">
      {groups.map((group) => (
        <section key={group.brand} className="space-y-4" data-testid="brand-group">
          {showBrandHeadings && (
            <h2 className="border-b border-border/60 pb-3 text-lg font-bold uppercase tracking-wide" data-no-translate>
              {group.brand}
            </h2>
          )}
          {group.products.map((product) => (
            <RetailStyleCard
              key={product.id}
              product={product}
              changeDisabledReason={changeDisabledReason}
              {...cardProps}
            />
          ))}
        </section>
      ))}
    </div>
  );
}

function filterByPhotoStatus(filters: RetailCatalogFilters, hasPhoto: boolean, variant: RetailVariant) {
  if (filters.photoStatus === "with" && !hasPhoto) return false;
  if (filters.photoStatus === "without" && hasPhoto) return false;
  // Only show variants assigned to the chosen location; a different branch
  // can hold other sizes/colors of the same style.
  if (filters.locationId && !variant.stocks.some((stock) => stock.locationId === Number(filters.locationId)))
    return false;
  const quantity = variantQuantity(variant, filters.locationId);
  if (filters.stockStatus === "low" && !filters.locationId) {
    return variant.stocks.some((stock) => matchesStockStatus(stock.quantity, "low", variant.lowStockThreshold));
  }
  return matchesStockStatus(quantity, filters.stockStatus, variant.lowStockThreshold);
}
