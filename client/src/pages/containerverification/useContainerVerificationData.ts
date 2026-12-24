// Extracted from ./ContainerVerification.tsx to keep that module under the source-size cap.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { ClientErrorLike } from "@/lib/clientError";
import { getErrorDetails } from "@shared/errorUtils";
import { useCallback, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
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
      if (!res.ok) throw new Error("Failed to fetch suppliers");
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
      if (!res.ok) throw new Error("Failed to fetch proformas");
      return res.json();
    },
    enabled: !!selectedSupplierId,
  });

  const { data: loadedItems = [] } = useQuery<LoadedItem[]>({
    queryKey: [API.containers.list.path, containerId, "loaded-items"],
    queryFn: async () => {
      const res = await fetch(`/api/containers/${containerId}/loaded-items`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch loaded items");
      return res.json();
    },
    enabled: !!containerId && !!containerData?.container,
  });

  const addItemMutation = useMutation({
    mutationFn: async (data: LoadedItemDraft) => {
      const res = await apiRequest("POST", `/api/containers/${containerId}/loaded-items`, data);
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.containers.list.path, containerId, "loaded-items"] });
      if (verificationResult) void generateComparison();
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      toast({ title: "Save failed", description: e.message, variant: "destructive" });
    },
  });

  const updateItemMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: LoadedItemDraft }) => {
      const res = await apiRequest("PATCH", `/api/container-loaded-items/${id}`, data);
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.containers.list.path, containerId, "loaded-items"] });
      if (verificationResult) void generateComparison();
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      toast({ title: "Update failed", description: e.message, variant: "destructive" });
    },
  });

  const deleteItemMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/container-loaded-items/${id}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.containers.list.path, containerId, "loaded-items"] });
      if (verificationResult) void generateComparison();
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      toast({ title: "Delete failed", description: e.message, variant: "destructive" });
    },
  });

  const syncLoadedItemsFromContainer = useCallback(async (): Promise<LoadedItemSyncResult> => {
    const res = await apiRequest("POST", `/api/containers/${containerId}/auto-populate-loaded-items?replace=true`);
    return res.json() as Promise<LoadedItemSyncResult>;
  }, [containerId]);

  const autoPopulateMutation = useMutation({
    mutationFn: async (_showToast: boolean) => syncLoadedItemsFromContainer(),
    onSuccess: (data, showToast) => {
      queryClient.setQueryData<LoadedItem[]>([API.containers.list.path, containerId, "loaded-items"], data.items);
      if (!showToast) return;
      const skippedMsg = data.skipped > 0 ? ` (${data.skipped} skipped - missing barcodes)` : "";
      toast({
        title: "Container items refreshed",
        description: `${data.imported} current item lines loaded from the latest container details${skippedMsg}`,
      });
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      toast({ title: "Update failed", description: e.message, variant: "destructive" });
    },
  });

  const importMutation = useMutation({
    mutationFn: async (
      items: { barcode: string; itemName: string; qty: number; weightPerBale: string; pricePerBale: string }[]
    ) => {
      const res = await apiRequest("POST", `/api/containers/${containerId}/import-loaded-items`, { items });
      return res.json() as Promise<{ imported: number; items: LoadedItem[] }>;
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: [API.containers.list.path, containerId, "loaded-items"] });
      toast({ title: "Import complete", description: `${data.imported} items imported` });
      if (verificationResult) void generateComparison();
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      toast({ title: "Import error", description: e.message, variant: "destructive" });
    },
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
          toast({ title: "No data found", variant: "destructive" });
          return;
        }
        importMutation.mutate(items);
      } catch (err) {
        toast({ title: "Parse error", description: getErrorDetails(err).message, variant: "destructive" });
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
        toast({ title: "Select supplier and proforma first", variant: "destructive" });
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
        toast({ title: "Load failed", description: getErrorDetails(err).message, variant: "destructive" });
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
