import type { Dispatch, RefObject, SetStateAction } from "react";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { formatNumber } from "@/lib/formatNumber";
import type { QuantityPickerState } from "../../stocktransferorder/types";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog } from "@/i18n/catalog/stock-transfer-order";

type QuantityPickerDialogProps = {
  editVoucherId: number | null;
  handleAddToOrder: () => void | Promise<void>;
  pickerQuantity: string;
  quantityInputRef: RefObject<HTMLInputElement | null>;
  quantityPicker: QuantityPickerState;
  setPickerQuantity: Dispatch<SetStateAction<string>>;
  setQuantityPicker: Dispatch<SetStateAction<QuantityPickerState>>;
};

export function QuantityPickerDialog({
  editVoucherId,
  handleAddToOrder,
  pickerQuantity,
  quantityInputRef,
  quantityPicker,
  setPickerQuantity,
  setQuantityPicker,
}: QuantityPickerDialogProps) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  return (
    <Dialog open={quantityPicker.open} onOpenChange={(open) => setQuantityPicker({ ...quantityPicker, open })}>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle>{t("stock-transfer-order.addToOrder")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <PickedItemSummary quantityPicker={quantityPicker} />

          <div className="space-y-2">
            <Label htmlFor="picker-quantity">
              {t("stock-transfer-order.quantity")}
              {editVoucherId ? (
                <span className="text-muted-foreground font-normal ms-1 text-xs">
                  {t("stock-transfer-order.negativeReduceEG")}
                </span>
              ) : (
                ""
              )}
            </Label>
            <NumericInput
              id="picker-quantity"
              ref={quantityInputRef}
              step="0.001"
              value={pickerQuantity}
              onChange={(event) => setPickerQuantity(event.target.value)}
              placeholder={editVoucherId ? t("stock-transfer-order.eG1To") : t("stock-transfer-order.enterQuantity")}
              onKeyDown={(event) => {
                if (event.key === "Enter") void handleAddToOrder();
              }}
              data-testid="input-picker-quantity"
            />
            {parseFloat(pickerQuantity) > quantityPicker.availableQty && parseFloat(pickerQuantity) > 0 && (
              <p className="text-sm text-destructive flex items-center gap-1">
                <AlertCircle className="h-3 w-3" />
                {t("stock-transfer-order.exceedsAvailableStock")}
              </p>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setQuantityPicker({ ...quantityPicker, open: false })}>
            {t("stock-transfer-order.cancel")}
          </Button>
          <Button
            onClick={voidAsync(handleAddToOrder)}
            disabled={
              !pickerQuantity ||
              parseFloat(pickerQuantity) === 0 ||
              isNaN(parseFloat(pickerQuantity)) ||
              (parseFloat(pickerQuantity) > 0 && parseFloat(pickerQuantity) > quantityPicker.availableQty)
            }
            data-testid="button-confirm-add"
          >
            {parseFloat(pickerQuantity) < 0
              ? t("stock-transfer-order.reduceQty")
              : t("stock-transfer-order.addToOrder")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PickedItemSummary({ quantityPicker }: { quantityPicker: QuantityPickerState }) {
  const { tNode } = useModuleTranslation(stockTransferOrderCatalog);
  return (
    <div className="p-3 bg-muted rounded-md">
      <p className="font-medium">{quantityPicker.stockItem?.name}</p>
      <p className="text-sm text-muted-foreground">
        {tNode("stock-transfer-order.from2", { locationName: quantityPicker.locationName })}
      </p>
      <p className="text-sm text-muted-foreground">
        {tNode("stock-transfer-order.available", {
          availableQty: <span className="font-mono">{formatNumber(quantityPicker.availableQty, 0)}</span>,
          uom: quantityPicker.stockItem?.uom,
        })}
      </p>
    </div>
  );
}
