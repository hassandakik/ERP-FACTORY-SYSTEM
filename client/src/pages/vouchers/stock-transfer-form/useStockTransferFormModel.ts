import { useState } from "react";
import type { StockTransferFormData, StockTransferFormProps } from "../stocktransferform/types";
import { exportStockTransfer } from "./exportStockTransfer";
import { submitTransfer } from "./submitTransfer";
import { useStockTransferFormQueries } from "./useStockTransferFormQueries";
import { useTransferHydration } from "./useTransferHydration";
import { useTransferLineLookup } from "./useTransferLineLookup";
import { useTransferLines } from "./useTransferLines";
import { useTransferRevisions } from "./useTransferRevisions";
import { useTransferSaveMutation } from "./useTransferSaveMutation";

/**
 * The ERP and POS stock transfer form. Each part owns its own state: `lines` the form being typed,
 * `lookup` the source and item pickers, `revisions` the saved transfer's history. The Excel import
 * keeps its state beside its dialog; only whether it is open is known here.
 */
export function useStockTransferFormModel({ voucherIdToEdit, isPOS, posUser }: StockTransferFormProps) {
  const source = useStockTransferFormQueries(posUser, isPOS, voucherIdToEdit);
  const { toast, modeApiRequest, formatAmount, setLocation, stockItems, locations, myLocations, posLocationId } =
    source;
  const { stockTransferToEdit } = source;
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [posImportDialogOpen, setPosImportDialogOpen] = useState(false);

  const lookup = useTransferLineLookup(isPOS && posLocationId ? posLocationId : null);
  const lines = useTransferLines(source, isPOS, lookup.setTransferInventorySource);
  const { stockTransferForm } = lines;
  useTransferHydration(stockTransferForm, source, voucherIdToEdit);

  const stockTransferMutation = useTransferSaveMutation({ ...source, stockTransferForm, voucherIdToEdit });
  const onStockTransferSubmit = (data: StockTransferFormData) =>
    submitTransfer(data, {
      save: stockTransferMutation.mutateAsync,
      toast,
      voucherIdToEdit,
      originalLoaded: !!stockTransferToEdit,
    });
  const revisions = useTransferRevisions({
    source,
    stockTransferForm,
    submit: onStockTransferSubmit,
    isPOS,
    voucherIdToEdit,
  });

  return {
    voucherIdToEdit,
    isPOS,
    toast,
    modeApiRequest,
    formatAmount,
    setLocation,
    stockItems,
    locations,
    myLocations,
    stockTransferToEdit,
    lines,
    lookup,
    revisions,
    importDialogOpen,
    setImportDialogOpen,
    posImportDialogOpen,
    setPosImportDialogOpen,
    stockTransferMutation,
    onStockTransferSubmit,
    handleExportStockTransfer: (detailed: boolean) =>
      exportStockTransfer(detailed, stockTransferForm.getValues(), locations, toast),
  };
}
export type StockTransferFormModel = ReturnType<typeof useStockTransferFormModel>;
