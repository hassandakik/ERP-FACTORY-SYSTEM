// Extracted from ./SupplierProformas.tsx to keep that module under the source-size cap.
import { useSaveAction } from "@/hooks/use-save-action";
import { useEscapeBack } from "@/hooks/use-escape-back";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams, useSearch } from "wouter";
import { useBackToParent } from "@/hooks/use-back-to-parent";
import { useCompany } from "@/contexts/CompanyContext";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import type { Proforma } from "./supplierProformaLineModel";
import { API } from "@/lib/api/endpoints";
import { supplierProformasText } from "@/i18n/catalog/supplier-proformas";
export { parseFiniteNumber, calculateLineTotal, type ProformaLine } from "./supplierProformaLineModel";

const BLANK_LINE = { barcode: "", itemName: "", qty: "0", weightPerBale: "0", pricePerBale: "0" };

/** Stands in for the name of a company this user cannot see. */
const numberedCompany = (id: number | undefined) =>
  supplierProformasText("supplier-proformas.companyNumber", { id: String(id) });

export function useSupplierProformasData() {
  const { toast } = useToast();
  const handleBack = useBackToParent();
  const recordChanges = useExistingRecordChangeAccess();
  const params = useParams<{ supplierId: string }>();
  const supplierId = parseInt(params.supplierId);
  const searchString = useSearch();
  const requestedProformaId = new URLSearchParams(searchString).get("proformaId");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { selectedCompany } = useCompany();
  useEscapeToParent(selectedCompany?.companyType === "properties" ? "/properties/suppliers" : "/suppliers");

  const [selectedProformaId, setSelectedProformaId] = useState<number | null>(null);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<(() => void) | null>(null);
  const [createRef, setCreateRef] = useState("");
  const [createNotes, setCreateNotes] = useState("");
  const [createDestinationId, setCreateDestinationId] = useState("");
  const [filterDestinationId, setFilterDestinationId] = useState("all");
  const { data: companies = [] } = useQuery<{ id: number; name: string; parentCompanyId?: number | null }[]>({
    queryKey: [API.companies.list.path],
  });
  const ownerCompanyId = selectedCompany?.id;
  const destinations = companies.filter(
    (company) => company.id === ownerCompanyId || company.parentCompanyId === ownerCompanyId
  );
  const destinationLabel = (id: number | null) =>
    companies.find((company) => company.id === (id ?? ownerCompanyId))?.name ?? numberedCompany(id ?? ownerCompanyId);
  const [addingLine, setAddingLine] = useState(false);
  const [newLine, setNewLine] = useState(BLANK_LINE);
  const [editingLineId, setEditingLineId] = useState<number | null>(null);
  const [editLineData, setEditLineData] = useState(BLANK_LINE);
  const [importTarget, setImportTarget] = useState<number | null>(null);
  const [renamingId, setRenamingId] = useState<number | null>(null);
  // Without this the page-wide Escape blurs the name field, and leaving the field saves it.
  useEscapeBack(renamingId !== null ? () => setRenamingId(null) : null, { priority: "layer" });
  const [renameValue, setRenameValue] = useState("");
  const renameInputRef = useRef<HTMLInputElement>(null);
  const {
    data: proformas,
    isLoading,
    isError,
    refetch,
  } = useQuery<Proforma[]>({
    queryKey: [API.suppliers.list.path, supplierId, "proformas"],
    queryFn: async () => {
      const res = await fetch(`/api/suppliers/${supplierId}/proformas`, { credentials: "include" });
      if (!res.ok) throw new Error(supplierProformasText("supplier-proformas.failedToFetchProformas"));
      return res.json();
    },
    enabled: !!supplierId,
  });

  useEffect(() => {
    if (!requestedProformaId || selectedProformaId || !proformas?.length) return;
    const parsedProformaId = Number.parseInt(requestedProformaId, 10);
    if (!Number.isFinite(parsedProformaId)) return;
    if (proformas.some((p) => p.id === parsedProformaId)) {
      setSelectedProformaId(parsedProformaId);
    }
  }, [requestedProformaId, proformas, selectedProformaId]);

  const { data: selectedProforma } = useQuery<Proforma>({
    queryKey: [API.suppliers.list.path, supplierId, "proformas", selectedProformaId],
    queryFn: async () => {
      const res = await fetch(`/api/suppliers/${supplierId}/proformas/${selectedProformaId}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(supplierProformasText("supplier-proformas.failedToFetchProforma"));
      return res.json();
    },
    enabled: !!selectedProformaId,
  });

  const createMutation = useSaveAction({
    mutationFn: async (data: { reference: string; notes: string; destinationCompanyId: number }) => {
      const res = await apiRequest("POST", `/api/suppliers/${supplierId}/proformas`, data);
      return res.json();
    },
    invalidate: [[API.suppliers.list.path, supplierId, "proformas"]],
    success: supplierProformasText("supplier-proformas.proformaCreated"),
    onSaved: (p: Proforma) => {
      setShowCreateDialog(false);
      setCreateRef("");
      setCreateNotes("");
      setCreateDestinationId("");
      setSelectedProformaId(p.id);
    },
    errorTitle: supplierProformasText("supplier-proformas.saveFailed"),
  });

  const deleteMutation = useSaveAction({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/suppliers/${supplierId}/proformas/${id}`);
    },
    invalidate: [[API.suppliers.list.path, supplierId, "proformas"]],
    success: supplierProformasText("supplier-proformas.proformaDeleted"),
    onSaved: (_data, id) => {
      if (selectedProformaId === id) setSelectedProformaId(null);
    },
    errorTitle: supplierProformasText("supplier-proformas.deleteFailed"),
  });

  const addLineMutation = useSaveAction({
    mutationFn: async (data: {
      barcode: string;
      itemName: string;
      qty: string;
      weightPerBale: string;
      pricePerBale: string;
    }) => {
      const res = await apiRequest("POST", `/api/suppliers/${supplierId}/proformas/${selectedProformaId}/lines`, data);
      return res.json();
    },
    invalidate: [[API.suppliers.list.path, supplierId, "proformas", selectedProformaId]],
    onSaved: () => {
      setAddingLine(false);
      setNewLine({ barcode: "", itemName: "", qty: "0", weightPerBale: "0", pricePerBale: "0" });
    },
    errorTitle: supplierProformasText("supplier-proformas.saveFailed"),
  });

  const updateLineMutation = useSaveAction({
    mutationFn: async ({ id, data }: { id: number; data: unknown }) => {
      const res = await apiRequest("PATCH", `/api/supplier-proforma-lines/${id}`, data);
      return res.json();
    },
    invalidate: [[API.suppliers.list.path, supplierId, "proformas", selectedProformaId]],
    onSaved: () => setEditingLineId(null),
    errorTitle: supplierProformasText("supplier-proformas.updateFailed"),
  });

  const deleteLineMutation = useSaveAction({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/supplier-proforma-lines/${id}`);
    },
    invalidate: [[API.suppliers.list.path, supplierId, "proformas", selectedProformaId]],
    errorTitle: supplierProformasText("supplier-proformas.deleteFailed"),
  });

  const renameMutation = useSaveAction({
    mutationFn: async ({ id, reference }: { id: number; reference: string }) => {
      const res = await apiRequest("PATCH", `/api/suppliers/${supplierId}/proformas/${id}`, { reference });
      return res.json();
    },
    invalidate: [
      [API.suppliers.list.path, supplierId, "proformas"],
      [API.suppliers.list.path, supplierId, "proformas", renamingId],
    ],
    success: supplierProformasText("supplier-proformas.proformaRenamed"),
    onSaved: () => setRenamingId(null),
    errorTitle: supplierProformasText("supplier-proformas.updateFailed"),
  });

  const startRename = (e: React.MouseEvent, p: Proforma) => {
    e.stopPropagation();
    setRenamingId(p.id);
    setRenameValue(p.reference);
  };

  const commitRename = (id: number) => {
    const trimmed = renameValue.trim();
    if (!trimmed) {
      setRenamingId(null);
      return;
    }
    renameMutation.mutate({ id, reference: trimmed });
  };

  useEffect(() => {
    if (renamingId !== null) renameInputRef.current?.focus();
  }, [renamingId]);

  const starMutation = useSaveAction({
    mutationFn: async (proformaId: number) => {
      const res = await apiRequest("PATCH", `/api/suppliers/${supplierId}/proformas/${proformaId}/star`, {});
      return res.json();
    },
    invalidate: [[API.suppliers.list.path, supplierId, "proformas"]],
    errorTitle: supplierProformasText("supplier-proformas.updateFailed"),
  });
  return {
    isError,
    refetch,
    addLineMutation,
    addingLine,
    commitRename,
    createDestinationId,
    createMutation,
    createNotes,
    createRef,
    deleteLineMutation,
    deleteMutation,
    destinationLabel,
    destinations,
    editLineData,
    editingLineId,
    fileInputRef,
    filterDestinationId,
    handleBack,
    importTarget,
    isLoading,
    newLine,
    ownerCompanyId,
    pendingDelete,
    proformas,
    recordChanges,
    renameInputRef,
    renameValue,
    renamingId,
    selectedProforma,
    selectedProformaId,
    setAddingLine,
    setCreateDestinationId,
    setCreateNotes,
    setCreateRef,
    setEditLineData,
    setEditingLineId,
    setFilterDestinationId,
    setImportTarget,
    setNewLine,
    setPendingDelete,
    setRenameValue,
    setRenamingId,
    setSelectedProformaId,
    setShowCreateDialog,
    showCreateDialog,
    starMutation,
    startRename,
    supplierId,
    toast,
    updateLineMutation,
  };
}
