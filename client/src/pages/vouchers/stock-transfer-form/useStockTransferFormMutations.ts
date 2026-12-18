// Extracted from ./useStockTransferFormModel.ts to keep that module under the source-size cap.
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation } from "@tanstack/react-query";
import { format } from "date-fns";
import { queryClient } from "@/lib/queryClient";
import type { StockTransferFormData } from "../stocktransferform/types";
import { useStockTransferFormSetup } from "./useStockTransferFormSetup";
import { API } from "@/lib/api/endpoints";

import { useTransferImport } from "./useTransferImport";
export function useStockTransferFormMutations({
  hydratedVoucherIdRef,
  lastKnownTransferIdRef,
  locations,
  modeApiRequest,
  modePrefix,
  pendingTransferRevisions,
  savingTransferRevisionRef,
  selectedCompany,
  setApproveRevisionTarget,
  setImportDestLocation,
  setImportDialogOpen,
  setImportFile,
  setImportNotes,
  setImportPreview,
  setImportValidationResult,
  setLocation,
  setTransferRevisionsExpanded,
  stockTransferForm,
  stockTransferToEdit,
  toast,
  voucherIdToEdit,
  voucherToEdit,
}: Pick<
  Awaited<ReturnType<typeof useStockTransferFormSetup>>,
  | "hydratedVoucherIdRef"
  | "lastKnownTransferIdRef"
  | "locations"
  | "modeApiRequest"
  | "modePrefix"
  | "pendingTransferRevisions"
  | "savingTransferRevisionRef"
  | "selectedCompany"
  | "setApproveRevisionTarget"
  | "setImportDestLocation"
  | "setImportDialogOpen"
  | "setImportFile"
  | "setImportNotes"
  | "setImportPreview"
  | "setImportValidationResult"
  | "setLocation"
  | "setTransferRevisionsExpanded"
  | "stockTransferForm"
  | "stockTransferToEdit"
  | "toast"
  | "voucherIdToEdit"
  | "voucherToEdit"
>) {
  const approveRevisionMutation = useMutation({
    mutationFn: async (revisionId: number) => {
      return modeApiRequest("POST", `/api/stock-transfer-revisions/${revisionId}/approve`, {});
    },
    onSuccess: () => {
      const applied = pendingTransferRevisions.length;
      toast({
        title: applied > 1 ? `${applied} revisions approved` : "Revision approved",
        description: "Quantities have been updated.",
      });
      setApproveRevisionTarget(null);
      setTransferRevisionsExpanded(true);
      hydratedVoucherIdRef.current = null;
      void queryClient.invalidateQueries({
        queryKey: [API.stockTransfers.root.path, lastKnownTransferIdRef.current, "revisions"],
      });
      void queryClient.invalidateQueries({ queryKey: [API.stockTransfers.root.path, voucherIdToEdit] });
      void queryClient.invalidateQueries({ queryKey: ["/api/stock-transfers/list"] });
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Approval failed", description: err.message, variant: "destructive" });
    },
  });

  const { importMutation, importParseMutation, importValidateMutation } = useTransferImport({
    modeApiRequest,
    toast,
    setImportDestLocation,
    setImportDialogOpen,
    setImportFile,
    setImportNotes,
    setImportPreview,
    setImportValidationResult,
  });
  const resetNewTransfer = () => {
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
  };
  const stockTransferMutation = useMutation({
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    mutationFn: async (data: StockTransferFormData) => {
      const isEditMode = !!voucherIdToEdit;
      const validEntries = data.entries.filter(
        (e) => e.stockItemId > 0 && e.sourceLocationId > 0 && parseFloat(e.quantity || "0") > 0
      );
      if (OFFLINE_MODE_ENABLED && isKnownOffline()) {
        const hasReconnectReviseTransfer = () => isEditMode || savingTransferRevisionRef.current || !selectedCompany?.id;
        if (hasReconnectReviseTransfer()) {
          throw new Error("Reconnect to revise a transfer.");
        }
        // Submit a single offline transfer including its lines. Never create
        // a separate voucher header, nor queue the tail of a live transfer.
        const result = await modeApiRequest("POST", API.stockTransfers.root.path, {
          destinationLocationId: data.destinationLocationId,
          effectiveDate: format(data.voucherDate, "yyyy-MM-dd"),
          notes: data.notes || "",
          optional: data.optional,
          allowNegativeInventory: false,
          items: validEntries.map(({ stockItemId, sourceLocationId, quantity, rate }) => ({
            stockItemId,
            sourceLocationId,
            quantity,
            rate,
          })),
        });
        return result.json();
      }
      const totalAmount = validEntries
        .reduce((sum, e) => sum + parseFloat(e.quantity || "0") * parseFloat(e.rate || "0"), 0)
        .toString();

      if (isEditMode) {
        const destLoc = locations.find((l) => l.id === data.destinationLocationId);
        const wasOptional = voucherToEdit?.optional === true;
        const wantOptional = data.optional;
        const isFinalizingTransfer = wasOptional && !wantOptional;
        const buildModeApiRequestInput = () => ({
          voucherDate: format(data.voucherDate, "yyyy-MM-dd"),
          description: data.notes?.trim() || `Stock transfer to ${destLoc?.name || ""}`,
          totalAmount,
          ...(wantOptional ? { optional: true } : {}),
        });
        await modeApiRequest("PATCH", `/api/vouchers/${voucherIdToEdit}`, buildModeApiRequestInput());
        if (stockTransferToEdit?.id) {
          await modeApiRequest("PUT", `/api/stock-transfers/${stockTransferToEdit.id}`, {
            destinationLocationId: data.destinationLocationId,
            notes: data.notes || "",
            items: validEntries.map((e) => ({
              stockItemId: e.stockItemId,
              sourceLocationId: e.sourceLocationId,
              quantity: e.quantity,
              rate: e.rate,
            })),
          });
        } else {
          await modeApiRequest("POST", API.stockTransfers.root.path, {
            voucherId: voucherIdToEdit,
            destinationLocationId: data.destinationLocationId,
            notes: data.notes || "",
            items: validEntries.map((e) => ({
              stockItemId: e.stockItemId,
              sourceLocationId: e.sourceLocationId,
              quantity: e.quantity,
              rate: e.rate,
            })),
          });
        }
        if (isFinalizingTransfer) {
          await modeApiRequest("POST", `/api/vouchers/${voucherIdToEdit}/finalize`, {});
        }
        return { id: voucherIdToEdit };
      }
      const destLoc = locations.find((l) => l.id === data.destinationLocationId);
      const resolveDescription = () => data.notes?.trim() || `Stock transfer to ${destLoc?.name || ""}`;
      const voucherRes = await modeApiRequest("POST", API.vouchers.root.path, {
        companyId: selectedCompany?.id,
        voucherType: "Stock Transfer",
        voucherNumber: `TRANSFER-${Date.now()}`,
        voucherDate: format(data.voucherDate, "yyyy-MM-dd"),
        description: resolveDescription(),
        totalAmount,
        optional: data.optional,
      });
      const voucher = await voucherRes.json();
      await modeApiRequest("POST", API.stockTransfers.root.path, {
        voucherId: voucher.id,
        destinationLocationId: data.destinationLocationId,
        notes: data.notes || "",
        items: validEntries.map((e) => ({
          stockItemId: e.stockItemId,
          sourceLocationId: e.sourceLocationId,
          quantity: e.quantity,
          rate: e.rate,
        })),
      });
      return voucher;
    },
    onSuccess: () => {
      const isEditMode = !!voucherIdToEdit;
      if (!savingTransferRevisionRef.current) {
        toast({ title: "Saved", description: `Stock transfer ${isEditMode ? "updated" : "created"} successfully` });
      }
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.daybook.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/inventory-by-location"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/location-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/stock-transfers/list"] });
      if (isEditMode) {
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
        title: "Save failed",
        description: error.message || `Failed to ${isEditMode ? "update" : "create"} stock transfer`,
        variant: "destructive",
      });
    },
  });
  return {
    approveRevisionMutation,
    importMutation,
    importParseMutation,
    importValidateMutation,
    stockTransferMutation,
  };
}
