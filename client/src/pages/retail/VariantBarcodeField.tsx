// Extracted from ./ProductVariantCard.tsx
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MobileBarcodeScanner } from "@/components/MobileBarcodeScanner";
import { Label } from "@/components/ui/label";
import { confirmAction } from "@/components/ConfirmHost";
import type { DraftVariant } from "./retailInventoryTypes";
import type { useProductEditorState } from "./useProductEditorState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { voidAsync } from "@/lib/voidAsync";

export type EditorState = ReturnType<typeof useProductEditorState>;

export interface VariantProps {
  variant: DraftVariant;
  variantIndex: number;
  updateVariant: EditorState["updateVariant"];
}

export function VariantBarcodeField({
  variant,
  variantIndex,
  updateVariant,
  unlockedBarcodes,
  setUnlockedBarcodes,
}: VariantProps & Pick<EditorState, "unlockedBarcodes" | "setUnlockedBarcodes">) {
  const { t } = useModuleTranslation(retailCatalog);

  const id = useId();
  return (
    <div className="col-span-2 min-w-0 space-y-1.5">
      <Label htmlFor={id}>{t("retail.productVariantCard.barcode")}</Label>
      <div className="flex gap-1">
        <Input
          id={id}
          className="h-10 min-w-0 font-mono"
          placeholder={t("retail.productVariantCard.autoGenerate")}
          value={variant.barcode}
          // Existing barcodes are printed on labels; editing requires an explicit unlock.
          readOnly={Boolean(variant.id) && !unlockedBarcodes.has(variantIndex)}
          onChange={(e) => updateVariant(variantIndex, { barcode: e.target.value })}
        />
        <MobileBarcodeScanner
          onScan={(code) => updateVariant(variantIndex, { barcode: code })}
          disabled={Boolean(variant.id) && !unlockedBarcodes.has(variantIndex)}
        />
        {variant.id && !unlockedBarcodes.has(variantIndex) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={voidAsync(async () => {
              if (
                await confirmAction({
                  title: "Printed labels with the old barcode will stop scanning. Change this barcode?",
                })
              ) {
                setUnlockedBarcodes((current) => new Set(current).add(variantIndex));
              }
            })}
          >
            {t("retail.productVariantCard.change")}
          </Button>
        )}
      </div>
    </div>
  );
}
