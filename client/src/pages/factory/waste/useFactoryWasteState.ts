// Extracted from ./FactoryWaste.tsx
import { useState } from "react";
import { type PeriodFilterValue } from "@/components/ui/period-filter";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useToast } from "@/hooks/use-toast";
import { getErrorMessage, isHandledGlobally } from "../factoryworkers/factoryWorkerErrors";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { getDefaultDateRange, type WasteEntry } from "./FactoryWasteHelpers";

import { toIsoLocalDate } from "@/lib/format/dates";

export function useFactoryWasteState() {
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const { formatDisplayDate } = useDateFormat();
  const recordChanges = useExistingRecordChangeAccess();
  const canAddWaste = recordChanges.canCreate("POST", "/api/factory/waste");
  const [period, setPeriod] = useState<PeriodFilterValue>(() => {
    const { from, to } = getDefaultDateRange();
    return { fromDate: from, toDate: to, preset: "custom" };
  });
  const { fromDate: from, toDate: to } = period;
  const [dialogOpen, setDialogOpen] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);

  const [formDate, setFormDate] = useState(toIsoLocalDate(new Date()));
  const [formKg, setFormKg] = useState("");
  const [formWasteType, setFormWasteType] = useState("");
  const [formReason, setFormReason] = useState("");
  const [formMixBatchId, setFormMixBatchId] = useState("");
  const [formSupplierId, setFormSupplierId] = useState("");
  const [formContainerId, setFormContainerId] = useState("");

  const wasteQuery = useQuery<WasteEntry[]>({
    queryKey: companyQueryKey("/api/factory/waste", selectedCompany?.id, from, to),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch(`/api/factory/waste?from=${from}&to=${to}`);
      if (!res.ok) throw new Error("Failed to load waste entries");
      // The kilos are a database decimal, so they arrive as text.
      const entries: WasteEntry[] = await res.json();
      return entries.map((entry) => ({ ...entry, kgWaste: Number(entry.kgWaste) || 0 }));
    },
  });

  const reportFailure = (title: string) => (error: Error) => {
    if (!isHandledGlobally(error)) toast({ title, description: getErrorMessage(error), variant: "destructive" });
  };

  const createMutation = useMutation({
    mutationFn: async (data: {
      date: string;
      kgWaste: number;
      wasteType?: string;
      reason?: string;
      mixBatchId?: number;
      supplierId?: number;
      containerId?: number;
    }) => {
      const res = await factoryApiRequest("POST", "/api/factory/waste", data);
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey("/api/factory/waste", selectedCompany?.id, from, to),
      });
      setDialogOpen(false);
      resetForm();
    },
    onError: reportFailure("Save failed"),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      await factoryApiRequest("DELETE", `/api/factory/waste/${id}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey("/api/factory/waste", selectedCompany?.id, from, to),
      });
      setPendingDeleteId(null);
    },
    onError: reportFailure("Delete failed"),
  });

  function resetForm() {
    setFormDate(toIsoLocalDate(new Date()));
    setFormKg("");
    setFormWasteType("");
    setFormReason("");
    setFormMixBatchId("");
    setFormSupplierId("");
    setFormContainerId("");
  }
  return {
    companyId: selectedCompany?.id,
    formatDisplayDate,
    recordChanges,
    canAddWaste,
    from,
    period,
    setPeriod,
    to,
    dialogOpen,
    setDialogOpen,
    setPendingDeleteId,
    pendingDeleteId,
    formDate,
    setFormDate,
    formKg,
    setFormKg,
    formWasteType,
    setFormWasteType,
    formReason,
    setFormReason,
    formMixBatchId,
    setFormMixBatchId,
    formSupplierId,
    setFormSupplierId,
    formContainerId,
    setFormContainerId,
    wasteQuery,
    createMutation,
    deleteMutation,
  };
}
