// Extracted from ./ShippingAvailabilityTable.tsx
import { useState, type Dispatch, type SetStateAction } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { AvailRow, EditingAvail } from "../types";
import { AVAIL_KEY } from "../utils";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";
import { saveErrorToast } from "@/lib/saveErrorToast";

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
  const [newRow, setNewRow] = useState({
    date: "",
    shippingCompany: "",
    availableContainers: "",
    note: "",
    details: "",
  });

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

  const addMutation = useMutation({
    mutationFn: () => apiRequest("POST", AVAIL_KEY, availabilityPayload(newRow)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [AVAIL_KEY] });
      setNewRow({ date: "", shippingCompany: "", availableContainers: "", note: "", details: "" });
      setAdding(false);
      toast({ title: t("factory-loading.rowAdded") });
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.failedToAdd") }),
  });

  const saveMutation = useMutation({
    mutationFn: (row: EditingAvail) => apiRequest("PATCH", `${AVAIL_KEY}/${row.id}`, availabilityPayload(row)),
    onSuccess: createSaveOnSuccess({ setEditing, toast, t }),
    onError: saveErrorToast(toast, { title: t("factory-loading.failedToSave") }),
  });

  const archiveMutation = useMutation({
    mutationFn: ({ id, archived }: { id: number; archived: boolean }) =>
      apiRequest("PATCH", `${AVAIL_KEY}/${id}`, { isArchived: archived }),
    onSuccess: (_response, variables) => {
      void queryClient.invalidateQueries({ queryKey: [AVAIL_KEY] });
      if (variables.archived) {
        setEditing(null);
        toast({ title: t("factory-loading.availabilityRowArchived") });
      } else {
        toast({ title: t("factory-loading.availabilityRowRestored") });
      }
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.failedToUpdateArchive") }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `${AVAIL_KEY}/${id}`, undefined),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [AVAIL_KEY] });
      toast({ title: t("factory-loading.rowDeleted") });
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.failedToDelete") }),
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
      setNewRow({ date: "", shippingCompany: "", availableContainers: "", note: "", details: "" });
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

function createSaveOnSuccess({
  setEditing,
  toast,
  t,
}: {
  setEditing: Dispatch<SetStateAction<EditingAvail | null>>;
  toast: ReturnType<typeof useToast>["toast"];
  t: typeof factoryLoadingText;
}) {
  return () => {
    void queryClient.invalidateQueries({ queryKey: [AVAIL_KEY] });
    setEditing(null);
    toast({ title: t("factory-loading.rowSaved") });
  };
}
