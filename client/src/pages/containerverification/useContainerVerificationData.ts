// Extracted from ./ContainerVerification.tsx to keep that module under the source-size cap.
import { useSaveAction } from "@/hooks/use-save-action";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { getErrorDetails } from "@shared/errorUtils";
import { useCallback, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useParams, useSearch } from "wouter";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { LoadedItem, LoadedItemDraft, VerificationResult } from "./types";
import type { ContainerDetailData } from "../containers/types";
import type { Supplier, SupplierProforma } from "@shared/schema";
import type { AuthMe } from "@shared/apiTypes";
import type { LoadedItemSyncResult, SupplierDetailResponse } from "./ContainerVerificationTypes";
import { API } from "@/lib/api/endpoints";
import { containerverificationText as text } from "@/i18n/catalog/containerverification";
import { doneToast, errorToast } from "@/lib/errorToast";

const itemsRefreshedToast = ({ imported, skipped }: LoadedItemSyncResult) =>
  doneToast(
    text("containerverification.containerItemsRefreshed"),
    skipped > 0
      ? text("containerverification.currentItemLinesLoadedSkipped", { imported, skipped })
      : text("containerverification.currentItemLinesLoaded", { imported })
  );

const importCompleteToast = (imported: number) =>
  doneToast(text("containerverification.importComplete"), text("containerverification.itemsImported", { imported }));

export function useContainerVerificationData() {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const searchString = useSearch();
  const autoCompare = new URLSearchParams(searchString).get("autoCompare") === "true";
  const autoSupplierId = new URLSearchParams(searchString).get("supplierId") || "";
  // Destination the Compare link was opened for (each destination has its own proforma).
  const autoDestinationCompanyId = Number(new URLSearchParams(searchString).get("destinationCompanyId")) || null;
  const params = useParams<{ containerId: string }>();
  useEscapeToParent();
  const containerId = parseInt(params.containerId);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Keep barcode-conflict diagnostics visible only to the Developer role.
  const { data: currentUser } = useQuery<AuthMe>({ queryKey: [API.auth.me.path] });
  const isDeveloper = hasRolePermission(currentUser?.role, "system.developer");

  const [selectedSupplierId, setSelectedSupplierId] = useState<string>("");
  const { selectedProformaId, setSelectedProformaId, verificationResult, setVerificationResult } =
    useProformaComparison();
  const [autoCompareTriggered, setAutoCompareTriggered] = useState(false);
  const [viewMode, setViewMode] = useState<"detailed" | "summary">("detailed");

  const { data: containerData } = useQuery<ContainerDetailData>({
    queryKey: [`/api/containers/${containerId}`],
    enabled: !!containerId,
  });

  const { data: suppliers = [] } = useQuery<Supplier[]>({
    queryKey: [API.suppliers.list.path, "allowParentFallback"],
    queryFn: async () => {
      const res = await fetch("/api/suppliers?allowParentFallback=true", { credentials: "include" });
      if (!res.ok) throw new Error(text("containerverification.failedToFetchSuppliers"));
      return res.json();
    },
  });

  const { data: selectedSupplierData } = useQuery<SupplierDetailResponse | null>({
    queryKey: [API.suppliers.list.path, selectedSupplierId],
    queryFn: async () => {
      if (!selectedSupplierId) return null;
      const res = await fetch(`/api/suppliers/${selectedSupplierId}`, { credentials: "include" });
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!selectedSupplierId && !suppliers.some((s) => String(s.id) === selectedSupplierId),
  });

  const { data: proformas = [] } = useQuery<SupplierProforma[]>({
    queryKey: [API.suppliers.list.path, selectedSupplierId, "proformas"],
    queryFn: async () => {
      if (!selectedSupplierId) return [];
      const res = await fetch(`/api/suppliers/${selectedSupplierId}/proformas`, { credentials: "include" });
      if (!res.ok) throw new Error(text("containerverification.failedToFetchProformas"));
      return res.json();
    },
    enabled: !!selectedSupplierId,
  });

  const { data: loadedItems = [] } = useQuery<LoadedItem[]>({
    queryKey: [API.containers.list.path, containerId, "loaded-items"],
    queryFn: async () => {
      const res = await fetch(`/api/containers/${containerId}/loaded-items`, { credentials: "include" });
      if (!res.ok) throw new Error(text("containerverification.failedToFetchLoaded"));
      return res.json();
    },
    enabled: !!containerId && !!containerData?.container,
  });

  const addItemMutation = useSaveAction({
    mutationFn: async (data: LoadedItemDraft) => {
      const res = await apiRequest("POST", `/api/containers/${containerId}/loaded-items`, data);
      return res.json();
    },
    invalidate: [[API.containers.list.path, containerId, "loaded-items"]],
    onSaved: () => {
      if (verificationResult) void generateComparison();
    },
    errorTitle: text("containerverification.saveFailed"),
  });

  const updateItemMutation = useSaveAction({
    mutationFn: async ({ id, data }: { id: number; data: LoadedItemDraft }) => {
      const res = await apiRequest("PATCH", `/api/container-loaded-items/${id}`, data);
      return res.json();
    },
    invalidate: [[API.containers.list.path, containerId, "loaded-items"]],
    onSaved: () => {
      if (verificationResult) void generateComparison();
    },
    errorTitle: text("containerverification.updateFailed"),
  });

  const deleteItemMutation = useSaveAction({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/container-loaded-items/${id}`);
    },
    invalidate: [[API.containers.list.path, containerId, "loaded-items"]],
    onSaved: () => {
      if (verificationResult) void generateComparison();
    },
    errorTitle: text("containerverification.deleteFailed"),
  });

  const syncLoadedItemsFromContainer = useCallback(async (): Promise<LoadedItemSyncResult> => {
    const res = await apiRequest("POST", `/api/containers/${containerId}/auto-populate-loaded-items?replace=true`);
    return res.json() as Promise<LoadedItemSyncResult>;
  }, [containerId]);

  const autoPopulateMutation = useSaveAction({
    mutationFn: async (_showToast: boolean) => syncLoadedItemsFromContainer(),
    onSaved: (data, showToast) => {
      queryClient.setQueryData<LoadedItem[]>([API.containers.list.path, containerId, "loaded-items"], data.items);
      if (!showToast) return;
      toast(itemsRefreshedToast(data));
    },
    errorTitle: text("containerverification.updateFailed"),
  });

  const importMutation = useSaveAction({
    mutationFn: async (
      items: { barcode: string; itemName: string; qty: number; weightPerBale: string; pricePerBale: string }[]
    ) => {
      const res = await apiRequest("POST", `/api/containers/${containerId}/import-loaded-items`, { items });
      return res.json() as Promise<{ imported: number; items: LoadedItem[] }>;
    },
    invalidate: [[API.containers.list.path, containerId, "loaded-items"]],
    onSaved: (data) => {
      toast(importCompleteToast(data.imported));
      if (verificationResult) void generateComparison();
    },
    errorTitle: text("containerverification.importError"),
  });

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (evt) => {
      const XLSX = await import("@/lib/excelHelper");
      try {
        const data = new Uint8Array(evt.target?.result as ArrayBuffer);
        const wb = await XLSX.read(data, { type: "array" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws);
        const items = rows
          .map((r) => ({
            barcode: String(r.Barcode || r.barcode || "").trim(),
            itemName: String(r["Item Name"] || r.itemName || r.Name || "").trim(),
            qty: parseInt(String(r.Qty || r.qty || r.Quantity || 0), 10) || 0,
            weightPerBale: String(r["Weight per Bale"] || r.weightPerBale || r.Weight || "0"),
            pricePerBale: String(r["Price per Bale"] || r.pricePerBale || r.Price || "0"),
          }))
          .filter((l) => l.barcode);
        if (items.length === 0) {
          toast(errorToast(text("containerverification.noDataFound")));
          return;
        }
        importMutation.mutate(items);
      } catch (err) {
        toast(errorToast(text("containerverification.parseError"), getErrorDetails(err).message));
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = "";
  };

  const generateComparison = useCallback(
    async (supplierId?: string, proformaId?: string, refreshContainerItems = true) => {
      const sid = supplierId ?? selectedSupplierId;
      const pid = proformaId ?? selectedProformaId;
      if (!sid || !pid) {
        toast(errorToast(text("containerverification.selectSupplierAndProforma")));
        return;
      }
      try {
        if (refreshContainerItems) {
          // Only refreshes the on-screen list: the comparison itself reads the
          // container's items directly, so a failed refresh must not block it.
          try {
            const syncResult = await syncLoadedItemsFromContainer();
            queryClient.setQueryData<LoadedItem[]>(
              [API.containers.list.path, containerId, "loaded-items"],
              syncResult.items
            );
          } catch {
            /* keep comparing against the container's live items */
          }
        }

        const res = await fetch(
          `/api/suppliers/${sid}/containers/${containerId}/verification-summary?proformaId=${pid}`,
          { credentials: "include", cache: "no-store" }
        );
        if (!res.ok) {
          const e = await res.json();
          throw new Error(e.message);
        }
        const data = await res.json();
        setVerificationResult(data);
      } catch (err) {
        toast(errorToast(text("containerverification.loadFailed"), getErrorDetails(err).message));
      }
    },
    [selectedSupplierId, selectedProformaId, containerId, toast, syncLoadedItemsFromContainer, setVerificationResult]
  );
  return {
    addItemMutation,
    autoCompare,
    autoCompareTriggered,
    autoPopulateMutation,
    autoSupplierId,
    autoDestinationCompanyId,
    containerData,
    containerId,
    deleteItemMutation,
    fileInputRef,
    generateComparison,
    handleFileImport,
    isDeveloper,
    loadedItems,
    navigate,
    proformas,
    selectedProformaId,
    selectedSupplierData,
    selectedSupplierId,
    setAutoCompareTriggered,
    setSelectedProformaId,
    setSelectedSupplierId,
    setVerificationResult,
    setViewMode,
    suppliers,
    toast,
    updateItemMutation,
    verificationResult,
    viewMode,
  };
}

/** A comparison belongs to the proforma it was made with, so choosing another one puts it away. */
function useProformaComparison() {
  const [selectedProformaId, setProformaId] = useState<string>("");
  const [verificationResult, setVerificationResult] = useState<VerificationResult | null>(null);
  const setSelectedProformaId = useCallback((id: string) => {
    setProformaId(id);
    setVerificationResult(null);
  }, []);
  return { selectedProformaId, setSelectedProformaId, verificationResult, setVerificationResult };
}
