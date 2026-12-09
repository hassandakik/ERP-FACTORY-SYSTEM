// Extracted from ./RetailCatalogList.tsx: one size/color row of a style card.
import { Archive, ArchiveRestore, Printer, Trash2 } from "lucide-react";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { RetailQuickPhotoButton } from "./RetailQuickPhotoButton";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import type { RetailVariantAction } from "./RetailCatalogList";
import { RetailPhotoGallery } from "./RetailProductImage";
import { money, type RetailProduct, type RetailVariant } from "./retailInventoryTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

function StockBadge({ quantity, lowThreshold }: { quantity: number; lowThreshold: number }) {
  const tone =
    quantity <= 0
      ? "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
      : quantity <= lowThreshold
        ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
        : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300";
  return (
    <span className={cn("inline-flex min-w-9 justify-center rounded-full px-2 py-0.5 text-sm font-bold", tone)}>
      {quantity}
    </span>
  );
}

/** Per-location stock of a variant (only the filtered location when one is set). */
function variantStockSummary(variant: RetailVariant, locationId: string): string {
  return (
    variant.stocks
      .filter((stock) => stock.quantity !== 0 && (!locationId || stock.locationId === Number(locationId)))
      .map((stock) => `${stock.locationName}: ${stock.quantity}`)
      .join(" · ") || "—"
  );
}

interface VariantActionProps {
  product: RetailProduct;
  variant: RetailVariant;
  onVariantAction: (action: RetailVariantAction, product: RetailProduct, variant: RetailVariant) => void;
  changeDisabledReason: string | null;
}

function VariantArchiveButton({ product, variant, onVariantAction, changeDisabledReason }: VariantActionProps) {
  return (
    <Button
      size="icon"
      variant="ghost"
      className="h-8 w-8"
      aria-label={changeDisabledReason ?? (variant.active ? "Archive variant" : "Restore variant")}
      title={changeDisabledReason ?? (variant.active ? "Archive variant" : "Restore variant")}
      disabled={!!changeDisabledReason}
      onClick={() => onVariantAction(variant.active ? "archive" : "restore", product, variant)}
    >
      {variant.active ? <Archive className="h-4 w-4" /> : <ArchiveRestore className="h-4 w-4" />}
    </Button>
  );
}

export function RetailVariantRow({
  product,
  variant,
  quantity,
  locationId,
  selected,
  onToggle,
  onVariantAction,
  changeDisabledReason,
}: VariantActionProps & {
  quantity: number;
  locationId: string;
  selected: boolean;
  onToggle: (variantId: number) => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);

  const role = useOptionalCompany()?.selectedCompany?.role;
  const deleteDisabledReason =
    changeDisabledReason ??
    (!["Admin", "Owner", "Developer"].includes(role ?? "")
      ? "Only an administrator, owner or developer can delete supplier stock."
      : !variant.active
        ? "Restore this archived variant before deleting supplier stock."
        : variant.quantity <= 0
          ? "No stock available to remove and credit the supplier."
          : null);
  // Exact-variant photos come first; generic style photos follow.
  // Never add photos from other color/size variants here.
  const images = [...(variant.imageUrls ?? []), ...(product.imageUrls ?? [])];
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-4 rounded-xl border border-border/70 bg-background/40 p-3 transition-colors hover:border-primary/30 sm:p-4",
        !variant.active && "bg-muted/40 opacity-70"
      )}
      data-testid="variant-row"
    >
      <Checkbox
        aria-label={t("retail.retailCatalogVariantRow.selectForLabels")}
        checked={selected}
        onCheckedChange={() => onToggle(variant.id)}
      />
      <div className="relative shrink-0">
        <RetailPhotoGallery
          images={images}
          title={`${product.name} · ${variant.color} / ${variant.size}`}
          imageClassName="h-28 w-28 rounded-xl border border-border/70 object-contain object-center shadow-sm sm:h-36 sm:w-36 lg:h-40 lg:w-40"
        />
        <RetailQuickPhotoButton product={product} variants={[variant]} disabledReason={changeDisabledReason} />
      </div>
      <div className="min-w-[150px] flex-1 space-y-2" data-no-translate>
        <div className="inline-flex rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-sm font-semibold text-foreground">
          {variant.color} / {variant.size}
          {!variant.active && <span className="ms-1 text-xs font-normal">(archived)</span>}
        </div>
        <div className="break-all font-mono text-xs text-muted-foreground">Barcode: {variant.barcode}</div>
        <div className="text-sm text-muted-foreground">
          Price: <span className="font-semibold text-foreground">{money(variant.sellingPrice)}</span>
        </div>
      </div>
      <StockBadge quantity={quantity} lowThreshold={variant.lowStockThreshold} />
      <div className="hidden min-w-32 text-xs text-muted-foreground md:block" data-no-translate>
        {variantStockSummary(variant, locationId)}
      </div>
      <div className="ms-auto flex gap-1 rounded-lg border border-border/50 bg-muted/20 p-1">
        <Button
          size="icon"
          variant="ghost"
          className="h-8 w-8"
          aria-label={t("retail.retailCatalogVariantRow.printBarcodeLabel")}
          title={t("retail.retailCatalogVariantRow.printBarcodeLabel")}
          onClick={() => onVariantAction("print", product, variant)}
        >
          <Printer className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 gap-1.5 border-destructive/30 text-destructive hover:text-destructive"
          aria-label={t("retail.retailCatalogVariantRow.deleteItemAndCreditSupplier")}
          title={deleteDisabledReason ?? "Delete item and deduct its purchase cost from supplier balance"}
          disabled={!!deleteDisabledReason}
          data-testid="retail-delete-variant"
          onClick={() => onVariantAction("delete", product, variant)}
        >
          <Trash2 className="h-4 w-4" />
          {t("retail.retailCatalogVariantRow.delete")}
        </Button>
        <VariantArchiveButton
          product={product}
          variant={variant}
          onVariantAction={onVariantAction}
          changeDisabledReason={changeDisabledReason}
        />
      </div>
    </div>
  );
}
