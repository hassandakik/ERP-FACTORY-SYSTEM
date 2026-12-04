// Extracted from ./ProductEditorSection.tsx: the editor card of one color/size variant.
import { useId } from "react";
import { X } from "lucide-react";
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
  const id = useId();
  return (
    <div className="space-y-1 md:col-span-2">
      <Label htmlFor={id}>Barcode</Label>
      <div className="flex gap-1">
        <Input
          id={id}
          className="font-mono"
          placeholder="Auto-generate"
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
            onClick={async () => {
              if (
                await confirmAction({
                  title: "Printed labels with the old barcode will stop scanning. Change this barcode?",
                })
              ) {
                setUnlockedBarcodes((current) => new Set(current).add(variantIndex));
              }
            }}
          >
            Change
          </Button>
        )}
      </div>
    </div>
  );
}

function VariantFields(props: VariantProps & Pick<EditorState, "unlockedBarcodes" | "setUnlockedBarcodes">) {
  const { variant, variantIndex, updateVariant } = props;
  const id = useId();
  return (
    <div className="grid gap-3 md:grid-cols-7">
      <div className="space-y-1">
        <Label htmlFor={`${id}-color`}>Color *</Label>
        <Input
          id={`${id}-color`}
          value={variant.color}
          onChange={(e) => updateVariant(variantIndex, { color: e.target.value })}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${id}-size`}>Size *</Label>
        <Input
          id={`${id}-size`}
          value={variant.size}
          onChange={(e) => updateVariant(variantIndex, { size: e.target.value })}
        />
      </div>
      <VariantBarcodeField {...props} />
      <div className="space-y-1">
        <Label htmlFor={`${id}-cost`}>Cost</Label>
        <Input
          id={`${id}-cost`}
          type="number"
          min="0"
          step="0.01"
          value={variant.cost}
          onChange={(e) => updateVariant(variantIndex, { cost: Number(e.target.value) })}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${id}-price`}>Selling price</Label>
        <Input
          id={`${id}-price`}
          type="number"
          min="0"
          step="0.01"
          value={variant.sellingPrice}
          onChange={(e) => updateVariant(variantIndex, { sellingPrice: Number(e.target.value) })}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${id}-low-stock`}>Low stock</Label>
        <Input
          id={`${id}-low-stock`}
          type="number"
          min="0"
          step="1"
          value={variant.lowStockThreshold}
          onChange={(e) => updateVariant(variantIndex, { lowStockThreshold: Number(e.target.value) })}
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
  const stock = variant.stocks[stockIndex];
  return (
    <div className="flex gap-2">
      <Select
        value={stock.locationId === "" ? "__none__" : String(stock.locationId)}
        onValueChange={(v) => {
          const stocks = variant.stocks.map((item, i) =>
            i === stockIndex ? { ...item, locationId: v !== "__none__" ? Number(v) : ("" as const) } : item
          );
          updateVariant(variantIndex, { stocks });
        }}
      >
        <SelectTrigger className="h-10 flex-1 text-sm" aria-label="Stock location">
          <SelectValue placeholder="Select location" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__none__">Select location</SelectItem>
          {locations
            .filter((location) => location.active !== false)
            .map((location) => (
              <SelectItem key={location.id} value={String(location.id)}>
                {location.name}
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
      <Input
        className="w-36"
        aria-label="Quantity at this location"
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
      {variant.stocks.length > 1 && (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Remove location"
          onClick={() => updateVariant(variantIndex, { stocks: variant.stocks.filter((_, i) => i !== stockIndex) })}
        >
          <X className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}

function VariantStocks({ locations, ...props }: VariantProps & { locations: EditorState["locations"] }) {
  const { variant, variantIndex, updateVariant } = props;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label>Stock by location</Label>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => updateVariant(variantIndex, { stocks: [...variant.stocks, { locationId: "", quantity: 0 }] })}
        >
          + Location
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
  const { draft, setDraft, updateVariant } = editor;
  const variantProps = { variant, variantIndex, updateVariant };
  return (
    <Card>
      <CardContent className="space-y-4 p-4">
        <VariantFields
          {...variantProps}
          unlockedBarcodes={editor.unlockedBarcodes}
          setUnlockedBarcodes={editor.setUnlockedBarcodes}
        />

        <VariantImages
          {...variantProps}
          uploadVariantImages={editor.uploadVariantImages}
          uploadingVariantIndex={editor.uploadingVariantIndex}
        />

        {!editor.hideInitialStock && <VariantStocks {...variantProps} locations={editor.locations} />}

        {draft.variants.length > 1 && !variant.id && (
          <Button
            type="button"
            variant="ghost"
            className="text-destructive"
            onClick={() =>
              setDraft((current) => ({
                ...current,
                variants: current.variants.filter((_, i) => i !== variantIndex),
              }))
            }
          >
            Remove variant
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
