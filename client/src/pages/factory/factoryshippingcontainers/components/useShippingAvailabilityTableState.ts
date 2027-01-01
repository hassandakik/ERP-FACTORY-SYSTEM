// Extracted from ./ShippingAvailabilityTable.tsx
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { AvailRow, EditingAvail } from "../types";
import { AVAIL_KEY } from "../utils";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

/** Enter follows the Save button: a new row needs its date and shipping company. */
const isCompleteNewRow = (row: { date: string; shippingCompany: string }) => !!row.date && !!row.shippingCompany.trim();

type AvailabilityDraft = {
  date: string;
  shippingCompany: string;
  availableContainers: string;
  note: string;
  details: string;
};

/** Request body for creating or saving an availability row. */
function availabilityPayload(row: AvailabilityDraft) {
  return {
    date: row.date,
    shippingCompany: row.shippingCompany.trim(),
    availableContainers: parseInt(row.availableContainers) || 0,
    note: row.note.trim() || null,
    details: row.details.trim() || null,
  };
}

const EMPTY_ROW = { date: "", shippingCompany: "", availableContainers: "", note: "", details: "" };

export function useShippingAvailabilityTableState() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const recordChanges = useExistingRecordChangeAccess();
  const canAddRow = recordChanges.canCreate("POST", AVAIL_KEY);
  const [editing, setEditing] = useState<EditingAvail | null>(null);
  const [adding, setAdding] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [archivedExpanded, setArchivedExpanded] = useState(false);
  const [newRow, setNewRow] = useState(EMPTY_ROW);

  const {
    data: rows = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<AvailRow[]>({
    queryKey: companyQueryKey(AVAIL_KEY, selectedCompany?.id, selectedCompany?.role),
    enabled: Boolean(selectedCompany?.id),
    placeholderData: () => undefined,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  const activeRows = rows.filter((row) => !row.isArchived);
  const archivedRows = rows
    .filter((row) => row.isArchived)
    .sort((a, b) => {
      const aTime = a.archivedAt ? new Date(a.archivedAt).getTime() : 0;
      const bTime = b.archivedAt ? new Date(b.archivedAt).getTime() : 0;
      return bTime - aTime;
    });

  const addMutation = useSaveAction({
    mutationFn: () => apiRequest("POST", AVAIL_KEY, availabilityPayload(newRow)),
    invalidate: [[AVAIL_KEY]],
    success: t("factory-loading.rowAdded"),
    onSaved: () => {
      setNewRow(EMPTY_ROW);
      setAdding(false);
    },
    errorTitle: t("factory-loading.failedToAdd"),
  });

  const saveMutation = useSaveAction({
    mutationFn: (row: EditingAvail) => apiRequest("PATCH", `${AVAIL_KEY}/${row.id}`, availabilityPayload(row)),
    invalidate: [[AVAIL_KEY]],
    success: t("factory-loading.rowSaved"),
    onSaved: () => setEditing(null),
    errorTitle: t("factory-loading.failedToSave"),
  });

  const archiveMutation = useSaveAction({
    mutationFn: ({ id, archived }: { id: number; archived: boolean }) =>
      apiRequest("PATCH", `${AVAIL_KEY}/${id}`, { isArchived: archived }),
    invalidate: [[AVAIL_KEY]],
    onSaved: (_response, variables) => {
      if (variables.archived) {
        setEditing(null);
        toast({ title: t("factory-loading.availabilityRowArchived") });
      } else {
        toast({ title: t("factory-loading.availabilityRowRestored") });
      }
    },
    errorTitle: t("factory-loading.failedToUpdateArchive"),
  });

  const deleteMutation = useSaveAction({
    mutationFn: (id: number) => apiRequest("DELETE", `${AVAIL_KEY}/${id}`, undefined),
    invalidate: [[AVAIL_KEY]],
    success: t("factory-loading.rowDeleted"),
    errorTitle: t("factory-loading.failedToDelete"),
  });

  function startEdit(row: AvailRow) {
    setEditing({
      id: row.id,
      date: row.date,
      shippingCompany: row.shippingCompany,
      availableContainers: String(row.availableContainers),
      note: row.note || "",
      details: row.details || "",
    });
  }

  function handleAddKey(e: React.KeyboardEvent) {
    if (e.key === "Enter" && isCompleteNewRow(newRow)) addMutation.mutate();
    if (e.key === "Escape") {
      setAdding(false);
      setNewRow(EMPTY_ROW);
    }
  }

  function handleEditKey(e: React.KeyboardEvent) {
    if (e.key === "Enter" && editing) saveMutation.mutate(editing);
    if (e.key === "Escape") setEditing(null);
  }
  return {
    recordChanges,
    canAddRow,
    editing,
    setEditing,
    setAdding,
    adding,
    expanded,
    setExpanded,
    setArchivedExpanded,
    archivedExpanded,
    newRow,
    setNewRow,
    isLoading,
    isError,
    refetch,
    activeRows,
    archivedRows,
    addMutation,
    saveMutation,
    archiveMutation,
    deleteMutation,
    startEdit,
    handleAddKey,
    handleEditKey,
  };
}
