// Extracted from ./DeductionsView.tsx
import { defined } from "@shared/defined";
import { useState, useMemo } from "react";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import type { FactoryWorker } from "@shared/schema";
import type { DeductionRecord } from "../types";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { useCompany } from "@/contexts/CompanyContext";
import { readCompleteWorkerDeductions } from "@/lib/readCompleteWorkerDeductions";
async function fetchFactoryWorkers(): Promise<FactoryWorker[]> {
  const res = await fetch(API.factory.workers.path, { credentials: "include" });
  return res.json();
}

export function useDeductionsViewState() {
  const { formatDisplayDate } = useDateFormat();
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();

  const formatDate = (d: string | null | undefined) => {
    if (!d) return "\u2014";
    try {
      return formatDisplayDate(new Date(d));
    } catch {
      return d;
    }
  };

  const [addOpen, setAddOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeductionRecord | null>(null);
  const [filterWorker, setFilterWorker] = useState("all");
  const [filterStatus, setFilterStatus] = useState("pending");
  const [form, setForm] = useState({
    workerId: "",
    amount: "",
    reason: "",
    deductionDate: toIsoLocalDate(new Date()),
  });

  const { data: workers = [] } = useQuery<FactoryWorker[]>({
    queryKey: [API.factory.workers.path],
    queryFn: fetchFactoryWorkers,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const { data, isLoading, isError, error, refetch } = useQuery<DeductionRecord[]>({
    queryKey: ["/api/factory/worker-deductions", selectedCompany?.id, selectedCompany?.role],
    enabled: !!selectedCompany?.id,
    queryFn: ({ signal }) =>
      readCompleteWorkerDeductions<DeductionRecord>(defined(selectedCompany, "selected company").id, signal),
  });
  const deductions = useMemo(() => (isError ? [] : (data ?? [])), [isError, data]);

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("POST", `/api/factory/workers/${form.workerId}/deductions`, {
        amount: form.amount,
        reason: form.reason || undefined,
        deductionDate: form.deductionDate,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to create deduction");
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/worker-deductions"] });
      toast({ title: "Deduction recorded" });
      setAddOpen(false);
      setForm({ workerId: "", amount: "", reason: "", deductionDate: toIsoLocalDate(new Date()) });
    },
    onError: (err: Error) => {
      if ((err as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async ({ workerId, id }: { workerId: number; id: number }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await fetch(`/api/factory/workers/${workerId}/deductions/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to delete deduction");
      }
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/worker-deductions"] });
      toast({ title: "Deduction deleted" });
      setDeleteTarget(null);
    },
    onError: (err: Error) => {
      if ((err as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Delete failed", description: err.message, variant: "destructive" });
    },
  });

  const filtered = useMemo(() => {
    let list = Array.isArray(deductions) ? deductions : [];
    if (filterWorker !== "all") list = list.filter((d) => d.workerId === parseInt(filterWorker));
    if (filterStatus === "pending") list = list.filter((d) => !d.applied);
    else if (filterStatus === "applied") list = list.filter((d) => d.applied);
    return list;
  }, [deductions, filterWorker, filterStatus]);

  const pendingTotal = useMemo(
    () => deductions.filter((d) => !d.applied).reduce((s, d) => s + parseFloat(d.amount || "0"), 0),
    [deductions]
  );
  const pendingCount = deductions.filter((d) => !d.applied).length;
  return {
    recordChanges,
    formatDate,
    setAddOpen,
    addOpen,
    setDeleteTarget,
    deleteTarget,
    filterWorker,
    setFilterWorker,
    filterStatus,
    setFilterStatus,
    form,
    setForm,
    workers,
    isLoading,
    isError,
    error,
    refetch,
    createMutation,
    deleteMutation,
    filtered,
    pendingTotal,
    pendingCount,
  };
}
