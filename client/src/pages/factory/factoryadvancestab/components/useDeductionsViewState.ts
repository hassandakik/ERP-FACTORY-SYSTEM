// Extracted from ./DeductionsView.tsx
import { assertRecordChange } from "../utils";
import { defined } from "@shared/defined";
import { useState, useMemo } from "react";
import { type ExistingRecordChangeAccess, useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useFormatters } from "@/lib/format/useFormatters";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import type { FactoryWorker } from "@shared/schema";
import type { DeductionRecord } from "../types";

import { toIsoLocalDate } from "@/lib/format/dates";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { API } from "@/lib/api/endpoints";
import { useCompany } from "@/contexts/CompanyContext";
import { readCompleteWorkerDeductions } from "@/lib/readCompleteWorkerDeductions";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";
import { saveErrorToast } from "@/lib/saveErrorToast";
async function fetchFactoryWorkers(): Promise<FactoryWorker[]> {
  const res = await fetch(API.factory.workers.path, { credentials: "include" });
  return res.json();
}

export function useDeductionsViewState() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const { formatDateOrDash: formatDate } = useFormatters();
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();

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
    queryKey: companyQueryKey(API.factory.workers.path, selectedCompany?.id),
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
    mutationFn: async () => saveDeduction(recordChanges, form),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/worker-deductions"] });
      toast({ title: t("factory-payroll.deductionRecorded") });
      setAddOpen(false);
      setForm({ workerId: "", amount: "", reason: "", deductionDate: toIsoLocalDate(new Date()) });
    },
    onError: saveErrorToast(toast, { title: t("factory-payroll.saveFailed") }),
  });

  const deleteMutation = useMutation({
    mutationFn: async ({ workerId, id }: { workerId: number; id: number }) => {
      assertRecordChange(recordChanges);
      const res = await fetch(`/api/factory/workers/${workerId}/deductions/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || t("factory-payroll.failedToDeleteDeduction"));
      }
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/worker-deductions"] });
      toast({ title: t("factory-payroll.deductionDeleted") });
      setDeleteTarget(null);
    },
    onError: saveErrorToast(toast, { title: t("factory-payroll.deleteFailed") }),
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

async function saveDeduction(
  recordChanges: ExistingRecordChangeAccess,
  form: { workerId: string; amount: string; reason: string; deductionDate: string }
) {
  assertRecordChange(recordChanges);
  const res = await apiRequest("POST", `/api/factory/workers/${form.workerId}/deductions`, {
    amount: form.amount,
    reason: form.reason || undefined,
    deductionDate: form.deductionDate,
  });
  return res.json();
}
