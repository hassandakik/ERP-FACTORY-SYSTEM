import { useEffect, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import type { StockTransferFormData } from "../stocktransferform/types";
import { stockTransferFormSchema } from "../stocktransferform/utils";
import { newTransferValues } from "./transferFormValues";
import { useTransferRateAutofill } from "./useTransferFormDerived";
import type { useStockTransferFormQueries } from "./useStockTransferFormQueries";

type TransferSource = ReturnType<typeof useStockTransferFormQueries>;

/** The transfer being typed: its form, its lines with their total, and the POS source location. */
export function useTransferLines(
  {
    posLocationId,
    locations,
    posLocationName,
  }: Pick<TransferSource, "posLocationId" | "locations" | "posLocationName">,
  isPOS: boolean,
  showSourceInventory: (locationId: number) => void
) {
  const stockTransferForm = useForm<StockTransferFormData>({
    resolver: zodResolver(stockTransferFormSchema),
    defaultValues: { ...newTransferValues(), optional: false },
  });
  const {
    fields: transferFields,
    append: appendTransfer,
    replace: replaceTransfer,
    remove: removeTransfer,
  } = useFieldArray({ control: stockTransferForm.control, name: "entries" });
  const transferEntries = stockTransferForm.watch("entries");
  const transferTotal = transferEntries.reduce(
    (sum, entry) => sum + parseFloat(entry.quantity || "0") * parseFloat(entry.rate || "0"),
    0
  );
  useTransferRateAutofill(transferEntries, stockTransferForm);

  const [posSelectedSourceId, setPosSelectedSourceId] = useState<number | null>(posLocationId ?? null);
  const posSelectedSourceName = isPOS
    ? locations.find((l) => l.id === posSelectedSourceId)?.name || posLocationName
    : "";
  useEffect(() => {
    if (isPOS && posSelectedSourceId && posSelectedSourceName) {
      const entries = stockTransferForm.getValues("entries");
      entries.forEach((_, index) => {
        stockTransferForm.setValue(`entries.${index}.sourceLocationId`, posSelectedSourceId);
        stockTransferForm.setValue(`entries.${index}.sourceLocationName`, posSelectedSourceName);
      });
      showSourceInventory(posSelectedSourceId);
    }
  }, [isPOS, posSelectedSourceId, posSelectedSourceName, showSourceInventory, stockTransferForm]);

  return {
    stockTransferForm,
    transferFields,
    appendTransfer,
    replaceTransfer,
    removeTransfer,
    transferEntries,
    transferTotal,
    posLocationName,
    posSelectedSourceId,
    setPosSelectedSourceId,
    posSelectedSourceName,
  };
}
