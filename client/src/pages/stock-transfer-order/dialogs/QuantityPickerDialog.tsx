import { z } from "zod";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField } from "@/components/form-dialog/FormDialogFields";
import { numberText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { Dispatch, SetStateAction } from "react";
import { AlertCircle } from "lucide-react";
import { formatQuantity } from "@/lib/format";
import type { QuantityPickerState } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog } from "@/i18n/catalog/stock-transfer-order";

type QuantityPickerDialogProps = {
  editVoucherId: number | null;
  handleAddToOrder: (quantity: string) => void | Promise<void>;
  quantityPicker: QuantityPickerState;
  setQuantityPicker: Dispatch<SetStateAction<QuantityPickerState>>;
};

const quantitySchema = z.object({ quantity: numberText() });

export function QuantityPickerDialog({
  editVoucherId,
  handleAddToOrder,
  quantityPicker,
  setQuantityPicker,
}: QuantityPickerDialogProps) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  const form = useFormDialogForm(quantitySchema, { quantity: "" });
  const quantity = parseFloat(form.watch("quantity"));
  const exceedsStock = quantity > 0 && quantity > quantityPicker.availableQty;
  const blocked = quantity === 0 || isNaN(quantity) || exceedsStock;
  return (
    <FormDialog
      open={quantityPicker.open}
      onOpenChange={(open) => setQuantityPicker({ ...quantityPicker, open })}
      form={form}
      resetValues={{ quantity: "" }}
      title={t("stock-transfer-order.addToOrder")}
      onSubmit={(values) => handleAddToOrder(values.quantity)}
      submit={{
        disabled: blocked,
        label: quantity < 0 ? t("stock-transfer-order.reduceQty") : t("stock-transfer-order.addToOrder"),
        testId: "button-confirm-add",
      }}
      cancel={{ label: t("stock-transfer-order.cancel") }}
      contentClassName="sm:max-w-[400px]"
    >
      <PickedItemSummary quantityPicker={quantityPicker} />
      <FormNumberField
        control={form.control}
        name="quantity"
        label={
          <>
            {t("stock-transfer-order.quantity")}
            {editVoucherId ? (
              <span className="text-muted-foreground font-normal ms-1 text-xs">
                {t("stock-transfer-order.negativeReduceEG")}
              </span>
            ) : null}
          </>
        }
        testId="input-picker-quantity"
        inputProps={{
          step: "0.001",
          // Enter on a quantity that cannot be added says why.
          onKeyDown: (event) => {
            if (event.key === "Enter" && blocked) void handleAddToOrder(form.getValues("quantity"));
          },
          placeholder: editVoucherId ? t("stock-transfer-order.eG1To") : t("stock-transfer-order.enterQuantity"),
        }}
      />
      {exceedsStock && (
        <p className="text-sm text-destructive flex items-center gap-1">
          <AlertCircle className="h-3 w-3" />
          {t("stock-transfer-order.exceedsAvailableStock")}
        </p>
      )}
    </FormDialog>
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
          availableQty: <span className="font-mono">{formatQuantity(quantityPicker.availableQty, 0)}</span>,
          uom: quantityPicker.stockItem?.uom,
        })}
      </p>
    </div>
  );
}
