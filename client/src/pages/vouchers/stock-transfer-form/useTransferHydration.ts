import { useEffect } from "react";
import type { UseFormReturn } from "react-hook-form";
import { parseDateLocal } from "@/components/vouchers/PrintTemplate";
import { rememberHydratedVoucherVersion, sharedEditVersion } from "@/lib/voucherEditVersion";
import type { StockTransferFormData } from "../stocktransferform/types";
import { emptyTransferLine } from "./transferFormValues";
import type { StockTransferLineItem } from "./transferFormTypes";
import type { useStockTransferFormQueries } from "./useStockTransferFormQueries";

type TransferSource = ReturnType<typeof useStockTransferFormQueries>;

function toFormEntry(
  item: StockTransferLineItem,
  named: StockTransferLineItem | undefined,
  locations: TransferSource["locations"],
  stockItems: TransferSource["stockItems"]
) {
  const sourceLocation = locations.find((l) => l.id === item.sourceLocationId);
  const stockItem = stockItems.find((s) => s.id === item.stockItemId);
  return {
    sourceLocationId: item.sourceLocationId || 0,
    sourceLocationName: sourceLocation?.name || named?.sourceLocationName || "",
    stockItemId: item.stockItemId || 0,
    stockItemCode: stockItem?.code || named?.stockItemCode || "",
    stockItemName: stockItem?.name || named?.stockItemName || "",
    quantity: item.quantity || "0",
    rate: item.rate || "0",
  };
}

/** The same line on the voucher, which names items and locations this browser's lists may lack. */
function namedLine(lines: StockTransferLineItem[] | undefined, item: StockTransferLineItem) {
  return lines?.find(
    (line) => line.stockItemId === item.stockItemId && line.sourceLocationId === item.sourceLocationId
  );
}

/** Fills the form once with the saved transfer, and again after an approved revision changed it. */
export function useTransferHydration(
  stockTransferForm: UseFormReturn<StockTransferFormData>,
  {
    stockTransferToEdit,
    voucherToEdit,
    locations,
    stockItems,
    hydratedVoucherIdRef,
  }: Pick<
    TransferSource,
    "stockTransferToEdit" | "voucherToEdit" | "locations" | "stockItems" | "hydratedVoucherIdRef"
  >,
  voucherIdToEdit: number | null
) {
  useEffect(() => {
    const matchesStockTransferEditItems = () =>
      stockTransferToEdit &&
      stockTransferToEdit.items &&
      voucherToEdit &&
      typeof voucherToEdit.voucherDate === "string" &&
      voucherToEdit.voucherDate.trim().length > 0 &&
      locations.length > 0 &&
      stockItems.length > 0;
    if (matchesStockTransferEditItems()) {
      if (hydratedVoucherIdRef.current === voucherIdToEdit) return;
      const formEntries = (stockTransferToEdit.items as StockTransferLineItem[]).map((item) =>
        toFormEntry(item, namedLine(voucherToEdit?.transferData?.items, item), locations, stockItems)
      );
      stockTransferForm.reset({
        voucherDate: voucherToEdit ? parseDateLocal(voucherToEdit.voucherDate) : new Date(),
        destinationLocationId: stockTransferToEdit.destinationLocationId || 0,
        entries: formEntries.length > 0 ? formEntries : [emptyTransferLine()],
        notes: stockTransferToEdit.notes || "",
        optional: voucherToEdit?.optional || false,
      });
      hydratedVoucherIdRef.current = voucherIdToEdit;
      if (voucherIdToEdit) {
        const editVersion = sharedEditVersion(voucherToEdit, stockTransferToEdit);
        rememberHydratedVoucherVersion({ id: voucherIdToEdit, editVersion });
      }
    }
  }, [
    stockTransferToEdit,
    voucherToEdit,
    locations,
    stockItems,
    stockTransferForm,
    hydratedVoucherIdRef,
    voucherIdToEdit,
  ]);
}
