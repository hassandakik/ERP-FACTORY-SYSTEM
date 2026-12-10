// Extracted from ./RetailProductEditor.tsx to keep that module under the source-size cap.
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { blankVariant } from "./retailInventoryTypes";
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

  const { draft, setDraft } = editor;
  return (
    <div className="space-y-3 border-t pt-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-semibold">{t("retail.productEditorSection.colorsSizesVariants")}</h3>
          <p className="text-xs text-muted-foreground">
            {t("retail.productEditorSection.eachColorAndSizeCombinationHas")}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => setDraft((current) => ({ ...current, variants: [...current.variants, blankVariant()] }))}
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
    </div>
  );
}
