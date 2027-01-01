// Extracted from ./FactoryWorkerBonusesTab.tsx to keep that module under the source-size cap.
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";

import { toIsoLocalDate } from "@/lib/format/dates";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText } from "@/i18n/catalog/factory-staff";
interface Worker {
  id: number;
  fullName: string;
  employeeCode: string | null;
}

export interface BonusRecord {
  id: number;
  workerId: number;
  bonusDate: string;
  amount: string;
  notes: string | null;
  status: "pending" | "paid" | "reversed";
  source?: "worker" | "production_manual" | "production_weekly" | "production_daily";
  voucherId?: number;
  cashAccountId: number | null;
  cashAccountName: string | null;
  paidDate: string | null;
  workerName: string;
  employeeCode: string;
}

interface CashAccount {
  id: number;
  name: string;
  code: string;
}

export const today = () => toIsoLocalDate(new Date());

export const emptyWorkerBonus = () => ({ workerId: "", bonusDate: today(), amount: "", notes: "" });

export function useFactoryWorkerBonusesTabState() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const { selectedCompany } = useCompany();
  const recordChanges = useExistingRecordChangeAccess();
  const [workerFilter, setWorkerFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "paid">("all");
  const [payOpen, setPayOpen] = useState<BonusRecord | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<BonusRecord | null>(null);
  const addBonus = useAddWorkerBonus();

  const { data: workers = [] } = useQuery<Worker[]>({
    queryKey: companyQueryKey("/api/factory/workers?profile=picker", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch("/api/factory/workers?profile=picker", { credentials: "include" });
      if (!res.ok) throw new Error(t("factory-staff.failed"));
      return res.json();
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const { data: cashAccounts = [] } = useQuery<CashAccount[]>({
    queryKey: companyQueryKey("/api/factory/cash-accounts", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch("/api/factory/cash-accounts", { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const qKey = useMemo(
    () => companyQueryKey("/api/factory/worker-bonuses", selectedCompany?.id, workerFilter, statusFilter),
    [selectedCompany?.id, workerFilter, statusFilter]
  );

  const {
    data: bonuses = [],
    isLoading,
    isLoadingError: bonusesFailed,
    refetch: reloadBonuses,
  } = useQuery<BonusRecord[]>({
    queryKey: qKey,
    enabled: Boolean(selectedCompany?.id),
    queryFn: () => readBonuses(workerFilter, statusFilter),
  });

  const pendingTotal = useMemo(
    () => bonuses.filter((b) => b.status === "pending").reduce((s, b) => s + parseFloat(b.amount || "0"), 0),
    [bonuses]
  );

  const payMutation = useSaveAction({
    mutationFn: async (values: { cashAccountId: string; paidDate: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      if (!payOpen) return;
      const res = await fetch(`/api/factory/worker-bonuses/${payOpen.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ cashAccountId: parseInt(values.cashAccountId), paidDate: values.paidDate }),
      });
      if (!res.ok) {
        const e = await res.json();
        throw new Error(e.message);
      }
      return res.json();
    },
    invalidate: [["/api/factory/worker-bonuses"]],
    success: t("factory-staff.bonusMarkedAsPaid"),
    onSaved: () => {
      setPayOpen(null);
    },
    errorTitle: t("factory-staff.updateFailed"),
  });

  const deleteMutation = useSaveAction({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await fetch(`/api/factory/worker-bonuses/${id}`, { method: "DELETE", credentials: "include" });
      if (!res.ok) {
        const e = await res.json();
        throw new Error(e.message);
      }
    },
    invalidate: [["/api/factory/worker-bonuses"]],
    success: t("factory-staff.bonusDeleted"),
    onSaved: () => {
      setDeleteConfirm(null);
    },
    errorTitle: t("factory-staff.deleteFailed"),
  });
  return {
    ...addBonus,
    bonusesFailed,
    reloadBonuses,
    AdminDialog,
    bonuses,
    cashAccounts,
    deleteConfirm,
    deleteMutation,
    isLoading,
    payMutation,
    payOpen,
    pendingTotal,
    recordChanges,
    setDeleteConfirm,
    setPayOpen,
    setStatusFilter,
    setWorkerFilter,
    statusFilter,
    workerFilter,
    workers,
    wrapAdminAction,
  };
}

/** The "add bonus" dialog: a new bonus is recorded as pending. */
function useAddWorkerBonus() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const [addOpen, setAddOpen] = useState(false);
  const addMutation = useSaveAction({
    mutationFn: async (values: ReturnType<typeof emptyWorkerBonus>) => {
      const res = await fetch("/api/factory/worker-bonuses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          workerId: parseInt(values.workerId),
          bonusDate: values.bonusDate,
          amount: values.amount,
          notes: values.notes || null,
        }),
      });
      if (!res.ok) {
        const e = await res.json();
        throw new Error(e.message);
      }
      return res.json();
    },
    invalidate: [["/api/factory/worker-bonuses"]],
    success: t("factory-staff.bonusRecordedAsPending"),
    onSaved: () => {
      setAddOpen(false);
    },
    errorTitle: t("factory-staff.saveFailed"),
  });
  return { addOpen, setAddOpen, addMutation };
}

async function readBonuses(workerFilter: string, statusFilter: string): Promise<BonusRecord[]> {
  const params = new URLSearchParams();
  if (workerFilter !== "all") params.set("workerId", workerFilter);
  if (statusFilter !== "all") params.set("status", statusFilter);
  const res = await fetch(`/api/factory/worker-bonuses?${params}`, { credentials: "include" });
  if (!res.ok) throw new Error(factoryStaffText("factory-staff.failed"));
  return res.json();
}
