import type { MutableRefObject } from "react";
import type { UseFormReturn } from "react-hook-form";
import { useSaveAction } from "@/hooks/use-save-action";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog, vouchersText } from "@/i18n/catalog/vouchers";
import type { Location, StockTransferFormData } from "../stocktransferform/types";
import type { TransferFormServices } from "./transferFormTypes";
import { newTransferValues } from "./transferFormValues";
import { createTransfer, createTransferOffline, updateTransfer } from "./transferSaveRequests";

export interface TransferSaveInput extends Pick<TransferFormServices, "modeApiRequest"> {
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
  voucherIdToEdit,
  voucherToEdit,
}: TransferSaveInput) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const resetNewTransfer = () => stockTransferForm.reset(newTransferValues());

  return useSaveAction({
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
    invalidate: [
      [API.vouchers.root.path],
      [API.daybook.root.path],
      [API.factory.daybook.path],
      [API.inventory.byLocation.path],
      [API.locations.summary.path],
      [API.stockTransfers.list.path],
      ...(voucherIdToEdit ? [[API.stockTransfers.root.path, voucherIdToEdit]] : []),
    ],
    // Saving a revision shows its own message and stays on the page.
    success: () =>
      savingTransferRevisionRef.current
        ? undefined
        : {
            title: t("vouchers.saved"),
            description: t(voucherIdToEdit ? "vouchers.stockTransferUpdated" : "vouchers.stockTransferCreated"),
          },
    onSaved: () => {
      if (!voucherIdToEdit) resetNewTransfer();
      else if (!savingTransferRevisionRef.current) setLocation(`${modePrefix}/daybook`);
    },
    onFailed: (error) => {
      if (error.name === "OfflineQueued") resetNewTransfer();
    },
    errorTitle: (error) => (error.name === "OfflineQueued" ? undefined : t("vouchers.saveFailed")),
    errorFallback: `Failed to ${voucherIdToEdit ? "update" : "create"} stock transfer`,
  });
}

async function saveTransfer(
  data: StockTransferFormData,
  form: Omit<TransferSaveInput, "modePrefix" | "setLocation" | "stockTransferForm">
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
