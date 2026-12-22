// Extracted from ./useStockTransferFormModel.ts to keep that module under the source-size cap.
import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import type { StockTransferFormData } from "../stocktransferform/types";
import { useStockTransferFormSetup } from "./useStockTransferFormSetup";
import { API } from "@/lib/api/endpoints";

type TransferEntry = StockTransferFormData["entries"][number];

/** The fields of one form line that the offline stock transfer submission sends. */
export const transferItem = ({ stockItemId, sourceLocationId, quantity, rate }: TransferEntry) => ({
  stockItemId,
  sourceLocationId,
  quantity,
  rate,
});

export function useStockTransferImportMutation({
  modeApiRequest,
  toast,
  setImportDialogOpen,
  setImportFile,
  setImportPreview,
  setImportValidationResult,
  setImportDestLocation,
  setImportNotes,
}: Pick<
  ReturnType<typeof useStockTransferFormSetup>,
  | "modeApiRequest"
  | "toast"
  | "setImportDialogOpen"
  | "setImportFile"
  | "setImportPreview"
  | "setImportValidationResult"
  | "setImportDestLocation"
  | "setImportNotes"
>) {
  return useMutation({
    mutationFn: async (data: unknown) => {
      const res = await modeApiRequest("POST", "/api/stock-transfer-import/import-multi-source", data);
      return res.json();
    },
    onSuccess: (data) => {
      toast({ title: "Import successful", description: `${data.itemsCount} items transferred successfully.` });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/inventory-by-location"] });
      void queryClient.invalidateQueries({ queryKey: [API.daybook.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/location-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/stock-transfers/list"] });
      setImportDialogOpen(false);
      setImportFile(null);
      setImportPreview(null);
      setImportValidationResult(null);
      setImportDestLocation("");
      setImportNotes("");
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      toast({ title: "Import error", description: error.message, variant: "destructive" });
    },
  });
}

export function resetTransferForm(
  stockTransferForm: ReturnType<typeof useStockTransferFormSetup>["stockTransferForm"]
) {
  stockTransferForm.reset({
    voucherDate: new Date(),
    destinationLocationId: 0,
    entries: [
      {
        sourceLocationId: 0,
        sourceLocationName: "",
        stockItemId: 0,
        stockItemCode: "",
        stockItemName: "",
        quantity: "",
        rate: "",
      },
    ],
    notes: "",
  });
}
