// Extracted from ./ProductEditorSection.tsx: the editor card of one color/size variant.
import { useId } from "react";
import { MapPin, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { MobileBarcodeScanner } from "@/components/MobileBarcodeScanner";
import { Label } from "@/components/ui/label";
import { confirmAction } from "@/components/ConfirmHost";
import type { DraftVariant } from "./retailInventoryTypes";
import type { useProductEditorState } from "./useProductEditorState";
import { VariantImages } from "./ProductVariantImages";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { voidAsync } from "@/lib/voidAsync";

export type EditorState = ReturnType<typeof useProductEditorState>;

export interface VariantProps {
  variant: DraftVariant;
  variantIndex: number;
  updateVariant: EditorState["updateVariant"];
}

function VariantBarcodeField({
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

function VariantFields(props: VariantProps & Pick<EditorState, "unlockedBarcodes" | "setUnlockedBarcodes">) {
  const { t } = useModuleTranslation(retailCatalog);

  const { variant, variantIndex, updateVariant } = props;
  const id = useId();
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
      <div className="min-w-0 space-y-1.5">
        <Label htmlFor={`${id}-color`}>{t("retail.productVariantCard.color")}</Label>
        <Input
          id={`${id}-color`}
          className="h-10"
          value={variant.color}
          onChange={(e) => updateVariant(variantIndex, { color: e.target.value })}
        />
      </div>
      <div className="min-w-0 space-y-1.5">
        <Label htmlFor={`${id}-size`}>{t("retail.productVariantCard.size")}</Label>
        <Input
          id={`${id}-size`}
          className="h-10"
          placeholder="e.g. M"
          value={variant.size}
          onChange={(e) => updateVariant(variantIndex, { size: e.target.value })}
        />
      </div>
      <VariantBarcodeField {...props} />
      <div className="min-w-0 space-y-1.5">
        <Label htmlFor={`${id}-cost`}>{t("retail.productVariantCard.cost")}</Label>
        <Input
          id={`${id}-cost`}
          className="h-10"
          type="number"
          min="0"
          step="0.01"
          value={variant.cost}
          onChange={(e) => updateVariant(variantIndex, { cost: Number(e.target.value) })}
        />
      </div>
      <div className="min-w-0 space-y-1.5">
        <Label htmlFor={`${id}-price`}>{t("retail.productVariantCard.sellingPrice")}</Label>
        <Input
          id={`${id}-price`}
          className="h-10"
          type="number"
          min="0"
          step="0.01"
          value={variant.sellingPrice}
          onChange={(e) => updateVariant(variantIndex, { sellingPrice: Number(e.target.value) })}
        />
      </div>
    </div>
  );
}

function VariantStockRow({
  variant,
  variantIndex,
  updateVariant,
  stockIndex,
  locations,
}: VariantProps & { stockIndex: number; locations: EditorState["locations"] }) {
  const { t } = useModuleTranslation(retailCatalog);

  const stock = variant.stocks[stockIndex];
  return (
    <div className="flex items-end gap-2">
      <div className="min-w-0 flex-1 space-y-1.5">
        <span className="block text-xs font-medium text-muted-foreground">
          {t("retail.productVariantCard.location2")}
        </span>
        <Select
          value={stock.locationId === "" ? "__none__" : String(stock.locationId)}
          onValueChange={(v) => {
            const stocks = variant.stocks.map((item, i) =>
              i === stockIndex ? { ...item, locationId: v !== "__none__" ? Number(v) : ("" as const) } : item
            );
            updateVariant(variantIndex, { stocks });
          }}
        >
          <SelectTrigger
            className="h-10 w-full text-sm sm:h-10"
            aria-label={t("retail.productVariantCard.stockLocation")}
          >
            <SelectValue placeholder={t("retail.productVariantCard.selectLocation")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">{t("retail.productVariantCard.selectLocation")}</SelectItem>
            {locations
              .filter((location) => location.active !== false)
              .map((location) => (
                <SelectItem key={location.id} value={String(location.id)}>
                  {location.name}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      </div>
      <div className="w-24 shrink-0 space-y-1.5 sm:w-32">
        <span className="block text-xs font-medium text-muted-foreground">
          {t("retail.productVariantCard.quantity")}
        </span>
        <Input
          className="h-10 text-center font-semibold tabular-nums"
          aria-label={t("retail.productVariantCard.quantityAtThisLocation")}
          type="number"
          step="0.001"
          value={stock.quantity}
          onChange={(e) => {
            const stocks = variant.stocks.map((item, i) =>
              i === stockIndex ? { ...item, quantity: Number(e.target.value) } : item
            );
            updateVariant(variantIndex, { stocks });
          }}
        />
      </div>
      {variant.stocks.length > 1 && (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="mb-0.5 shrink-0"
          aria-label={t("retail.productVariantCard.removeLocation")}
          onClick={() => updateVariant(variantIndex, { stocks: variant.stocks.filter((_, i) => i !== stockIndex) })}
        >
          <X className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}

function VariantStocks({ locations, ...props }: VariantProps & { locations: EditorState["locations"] }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { variant, variantIndex, updateVariant } = props;
  return (
    <div className="space-y-2 rounded-lg border border-primary/15 bg-primary/5 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
          <h4 className="text-sm font-semibold">{t("retail.productVariantCard.stockByLocation")}</h4>
        </div>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => updateVariant(variantIndex, { stocks: [...variant.stocks, { locationId: "", quantity: 0 }] })}
        >
          {t("retail.productVariantCard.location")}
        </Button>
      </div>
      {variant.stocks.map((_, stockIndex) => (
        <VariantStockRow
          key={`${variantIndex}-${stockIndex}`}
          {...props}
          stockIndex={stockIndex}
          locations={locations}
        />
      ))}
    </div>
  );
}

export function ProductVariantCard({
  variant,
  variantIndex,
  editor,
}: {
  variant: DraftVariant;
  variantIndex: number;
  editor: Pick<
    EditorState,
    | "draft"
    | "hideInitialStock"
    | "locations"
    | "setDraft"
    | "setUnlockedBarcodes"
    | "unlockedBarcodes"
    | "updateVariant"
    | "uploadVariantImages"
    | "uploadingVariantIndex"
  >;
}) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const { draft, setDraft, updateVariant } = editor;
  const variantProps = { variant, variantIndex, updateVariant };
  return (
    <Card className="gap-0 overflow-hidden rounded-xl py-0 shadow-none">
      <div className="flex min-w-0 items-center justify-between gap-2 border-b bg-muted/35 px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-sm font-semibold">
            {tNode("retail.productVariantCard.variant", { value: variantIndex + 1 })}
          </span>
          <span className="truncate text-xs text-muted-foreground">
            {variant.color || "Color"} · {variant.size || "Size not set"}
          </span>
        </div>
        {draft.variants.length > 1 && !variant.id && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={t("retail.productVariantCard.removeVariant")}
            className="shrink-0 text-destructive"
            disabled={editor.uploadingVariantIndex !== null}
            onClick={() =>
              setDraft((current) => ({
                ...current,
                variants: current.variants.filter((_, i) => i !== variantIndex),
              }))
            }
          >
            <X className="h-4 w-4" aria-hidden="true" /> {t("retail.productVariantCard.remove")}
          </Button>
        )}
      </div>
      <CardContent className="space-y-3 p-3 sm:p-4">
        <VariantFields
          {...variantProps}
          unlockedBarcodes={editor.unlockedBarcodes}
          setUnlockedBarcodes={editor.setUnlockedBarcodes}
        />

        {!editor.hideInitialStock && <VariantStocks {...variantProps} locations={editor.locations} />}

        <VariantImages
          {...variantProps}
          uploadVariantImages={editor.uploadVariantImages}
          uploadingVariantIndex={editor.uploadingVariantIndex}
        />
      </CardContent>
    </Card>
  );
}
