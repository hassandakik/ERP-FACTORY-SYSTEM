// Extracted from ./RetailProductEditor.tsx to keep that module under the source-size cap.
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { blankVariant, getDefaultRetailStockLocationId } from "./retailInventoryTypes";
import type { useProductEditorState } from "./useProductEditorState";
import { ProductVariantCard } from "./ProductVariantCard";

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
  const { draft, setDraft, locations, hideInitialStock } = editor;
  const mainLocationId = hideInitialStock ? "" : getDefaultRetailStockLocationId(locations);
  return (
    <div className="space-y-3 border-t pt-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-semibold">Colors / Sizes / Variants</h3>
          <p className="text-xs text-muted-foreground">
            Each color and size combination has its own barcode, photos, pricing and location stock.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => setDraft((current) => ({ ...current, variants: [...current.variants, blankVariant(mainLocationId)] }))}
        >
          <Plus className="mr-1 h-4 w-4" /> Add variant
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
