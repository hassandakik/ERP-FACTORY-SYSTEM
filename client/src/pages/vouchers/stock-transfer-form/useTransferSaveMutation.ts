import type { MutableRefObject } from "react";
import type { UseFormReturn } from "react-hook-form";
import { useMutation } from "@tanstack/react-query";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import type { ClientErrorLike } from "@/lib/clientError";
import { queryClient } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { useSaveErrorText } from "@/hooks/use-save-error-text";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog, vouchersText } from "@/i18n/catalog/vouchers";
import type { Location, StockTransferFormData } from "../stocktransferform/types";
import type { TransferFormServices } from "./transferFormTypes";
import { newTransferValues } from "./transferFormValues";
import { createTransfer, createTransferOffline, updateTransfer } from "./transferSaveRequests";

export interface TransferSaveInput extends TransferFormServices {
  locations: readonly Location[];
  modePrefix: string;
  savingTransferRevisionRef: MutableRefObject<boolean>;
  selectedCompany: { id: number; code?: string; name?: string; active?: boolean; companyType?: string } | null;
  setLocation: (path: string) => void;
  stockTransferForm: UseFormReturn<StockTransferFormData>;
  stockTransferToEdit: { id?: number } | undefined;
  voucherIdToEdit: number | null;
  voucherToEdit: { id?: number; optional?: boolean } | undefined;
}

/** Creates or updates the transfer; offline, one transfer with its lines waits on the device. */
export function useTransferSaveMutation({
  locations,
  modeApiRequest,
  modePrefix,
  savingTransferRevisionRef,
  selectedCompany,
  setLocation,
  stockTransferForm,
  stockTransferToEdit,
  toast,
  voucherIdToEdit,
  voucherToEdit,
}: TransferSaveInput) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const resetNewTransfer = () => stockTransferForm.reset(newTransferValues());

  const saveErrorText = useSaveErrorText();
  return useMutation({
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    mutationFn: (data: StockTransferFormData) =>
      saveTransfer(data, {
        locations,
        modeApiRequest,
        savingTransferRevisionRef,
        selectedCompany,
        stockTransferToEdit,
        voucherIdToEdit,
        voucherToEdit,
      }),
    onSuccess: () => {
      const isEditMode = !!voucherIdToEdit;
      if (!savingTransferRevisionRef.current) {
        toast({
          title: t("vouchers.saved"),
          description: t(isEditMode ? "vouchers.stockTransferUpdated" : "vouchers.stockTransferCreated"),
        });
      }
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.daybook.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      void queryClient.invalidateQueries({ queryKey: [API.inventory.byLocation.path] });
      void queryClient.invalidateQueries({ queryKey: [API.locations.summary.path] });
      void queryClient.invalidateQueries({ queryKey: [API.stockTransfers.list.path] });
      if (isEditMode) {
        void queryClient.invalidateQueries({ queryKey: [API.stockTransfers.root.path, voucherIdToEdit] });
        if (!savingTransferRevisionRef.current) setLocation(`${modePrefix}/daybook`);
      } else {
        resetNewTransfer();
      }
    },
    onError: (error: ClientErrorLike) => {
      if (error.name === "OfflineQueued") {
        resetNewTransfer();
        return;
      }
      if (error?._handledGlobally) return;
      const isEditMode = !!voucherIdToEdit;
      toast({
        title: t("vouchers.saveFailed"),
        description: saveErrorText(error, `Failed to ${isEditMode ? "update" : "create"} stock transfer`),
        variant: "destructive",
      });
    },
  });
}

async function saveTransfer(
  data: StockTransferFormData,
  form: Omit<TransferSaveInput, "modePrefix" | "setLocation" | "stockTransferForm" | "toast">
) {
  const { locations, modeApiRequest, selectedCompany, stockTransferToEdit, voucherIdToEdit, voucherToEdit } = form;
  const isEditMode = voucherIdToEdit != null && voucherIdToEdit !== 0;
  const validEntries = data.entries.filter(
    (e) => e.stockItemId > 0 && e.sourceLocationId > 0 && parseFloat(e.quantity || "0") > 0
  );
  if (OFFLINE_MODE_ENABLED && isKnownOffline()) {
    if (isEditMode || form.savingTransferRevisionRef.current || !selectedCompany?.id) {
      throw new Error(vouchersText("vouchers.reconnectToReviseA"));
    }
    return createTransferOffline(modeApiRequest, data, validEntries);
  }
  const totalAmount = validEntries
    .reduce((sum, e) => sum + parseFloat(e.quantity || "0") * parseFloat(e.rate || "0"), 0)
    .toString();

  if (isEditMode) {
    return updateTransfer(modeApiRequest, data, {
      voucherId: voucherIdToEdit,
      transferId: stockTransferToEdit?.id,
      wasOptional: voucherToEdit?.optional === true,
      locations,
      validEntries,
      totalAmount,
    });
  }

  return createTransfer(modeApiRequest, data, {
    companyId: selectedCompany?.id,
    locations,
    validEntries,
    totalAmount,
  });
}
