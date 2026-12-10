// Extracted from ./RetailProductEditor.tsx to keep that module under the source-size cap.
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { blankVariant, getDefaultRetailStockLocationId } from "./retailInventoryTypes";
import type { useProductEditorState } from "./useProductEditorState";
import { ProductVariantCard } from "./ProductVariantCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

export function ProductEditorSection(
  editor: Pick<
    ReturnType<typeof useProductEditorState>,
    | "draft"
    | "hideInitialStock"
    | "locations"
    | "setDraft"
    | "setUnlockedBarcodes"
    | "unlockedBarcodes"
    | "updateVariant"
    | "uploadVariantImages"
    | "uploadingVariantIndex"
  >
) {
  const { t } = useModuleTranslation(retailCatalog);

  const { draft, setDraft, locations, hideInitialStock } = editor;
  const mainLocationId = hideInitialStock ? "" : getDefaultRetailStockLocationId(locations);
  return (
    <section aria-label={t("retail.productEditorSection.productVariants")} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-semibold text-primary">
            02
          </span>
          <div>
            <h3 className="font-semibold">
              {t("retail.productEditorSection.colorsSizesVariants")}{" "}
              <span className="ms-1 text-xs font-normal text-muted-foreground">({draft.variants.length})</span>
            </h3>
            <p className="text-xs text-muted-foreground">
              {t("retail.productEditorSection.eachColorAndSizeCombinationHas")}
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          className="border-primary/30 text-primary"
          onClick={() =>
            setDraft((current) => ({ ...current, variants: [...current.variants, blankVariant(mainLocationId)] }))
          }
        >
          <Plus className="me-1 h-4 w-4" /> {t("retail.productEditorSection.addVariant")}
        </Button>
      </div>

      {draft.variants.map((variant, variantIndex) => (
        <ProductVariantCard
          key={variant.id ?? `new-${variantIndex}`}
          variant={variant}
          variantIndex={variantIndex}
          editor={editor}
        />
      ))}
    </section>
  );
}
