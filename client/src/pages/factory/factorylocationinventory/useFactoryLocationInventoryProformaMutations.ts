// Extracted from ./useFactoryLocationInventoryActions.ts
import { useMutation } from "@tanstack/react-query";
import { apiRequest, keyStartsWith, queryClient } from "@/lib/queryClient";
import type { FactoryProformaLine, ProformaMutationResult, RemoveBalesResult } from "./types";
import { useFactoryLocationInventoryState } from "./useFactoryLocationInventoryState";
import { API } from "@/lib/api/endpoints";

function invalidateAfterBaleRemoval(locationId: number | undefined) {
  void queryClient.invalidateQueries({ queryKey: [`/api/factory/location-inventory/${locationId}`] });
  void queryClient.invalidateQueries({ queryKey: [API.factory.bales.path], refetchType: "active" });
  void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
  void queryClient.invalidateQueries({
    queryKey: ["/api/factory/customer-orders/loading-list/priority-scan-configs"],
  });
  void queryClient.invalidateQueries({ queryKey: ["/api/factory/customer-orders/loading-list"] });
}

export function useFactoryLocationInventoryProformaMutations({
  isSilentAutoSaveRef,
  modeApiRequest,
  navigate,
  recordChanges,
  selectedLocation,
  setDeleteDialogOpen,
  setDeleteProduct,
  setDeleteQty,
  setDeleteReason,
  setDeleteSupervisorPass,
  setDeleteSupervisorUser,
  setRenameDialogOpen,
  setSavedProformaId,
  setSelectedLocation,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useFactoryLocationInventoryState>>,
  | "isSilentAutoSaveRef"
  | "modeApiRequest"
  | "navigate"
  | "recordChanges"
  | "selectedLocation"
  | "setDeleteDialogOpen"
  | "setDeleteProduct"
  | "setDeleteQty"
  | "setDeleteReason"
  | "setDeleteSupervisorPass"
  | "setDeleteSupervisorUser"
  | "setRenameDialogOpen"
  | "setSavedProformaId"
  | "setSelectedLocation"
  | "toast"
>) {
  const bulkCreateMutation = useMutation({
    mutationFn: async (data: {
      customerId: number;
      name: string;
      destination: string;
      isActive: boolean;
      lines: FactoryProformaLine[];
    }): Promise<ProformaMutationResult> => {
      const res = await modeApiRequest("POST", "/api/factory/customer-proformas/bulk", data);
      return await res.json();
    },
    onSuccess: (result: ProformaMutationResult) => {
      setSavedProformaId(result.id);
      void queryClient.invalidateQueries({ predicate: keyStartsWith("/api/factory/customer-proformas") });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/location-inventory"] });
    },
    onError: (error: Error) => {
      if (error?._handledGlobally) return;
      toast({ title: "Save failed", description: error.message, variant: "destructive" });
    },
  });

  const replaceLinesMutation = useMutation({
    mutationFn: async (data: { id: number; lines: FactoryProformaLine[] }): Promise<ProformaMutationResult> => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await modeApiRequest("PUT", `/api/factory/customer-proformas/${data.id}/replace-lines`, {
        lines: data.lines,
      });
      return await res.json();
    },
    onSuccess: (result: ProformaMutationResult) => {
      const silent = isSilentAutoSaveRef.current;
      isSilentAutoSaveRef.current = false;
      void queryClient.invalidateQueries({ predicate: keyStartsWith("/api/factory/customer-proformas") });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/location-inventory"] });
      setSavedProformaId(result.id);
      if (silent) {
        toast({ title: "Auto-saved", description: "Proforma saved automatically" });
      } else {
        toast({ title: "Proforma updated", description: "Lines saved successfully" });
        setTimeout(() => navigate("/factory/invoicing?tab=proformas"), 800);
      }
    },
    onError: (error: Error) => {
      isSilentAutoSaveRef.current = false;
      if (error?._handledGlobally) return;
      toast({ title: "Update failed", description: error.message, variant: "destructive" });
    },
  });

  const removeBalesMutation = useMutation({
    mutationFn: async (data: {
      productId: number;
      locationId: number;
      qty: number;
      supervisorUsername: string;
      supervisorPassword: string;
      reason: string;
    }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await modeApiRequest("POST", "/api/factory/stock-entry/remove-by-product", data);
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "Failed to remove bales");
      return json;
    },
    onSuccess: (result: RemoveBalesResult) => {
      toast({ title: "Removed", description: `${result.removed} bale(s) removed from stock.` });
      invalidateAfterBaleRemoval(selectedLocation?.id);
      setDeleteDialogOpen(false);
      setDeleteProduct(null);
      setDeleteQty(1);
      setDeleteSupervisorUser("");
      setDeleteSupervisorPass("");
      setDeleteReason("");
    },
    onError: (error: Error) => {
      if (error?._handledGlobally) return;
      toast({ title: "Remove failed", description: error.message, variant: "destructive" });
    },
  });

  const renameLocationMutation = useMutation({
    mutationFn: async ({ id, name }: { id: number; name: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("PATCH", `/api/locations/${id}`, { name });
      return res.json();
    },
    onSuccess: (updated) => {
      toast({ title: "Location renamed", description: `Renamed to "${updated.name}".` });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/locations"] });
      void queryClient.invalidateQueries({ queryKey: [API.locations.list.path] });
      if (selectedLocation?.id === updated.id) {
        setSelectedLocation(updated);
      }
      setRenameDialogOpen(false);
    },
    onError: (error: Error) => {
      toast({ title: "Rename failed", description: error.message, variant: "destructive" });
    },
  });
  return { bulkCreateMutation, replaceLinesMutation, removeBalesMutation, renameLocationMutation };
}
