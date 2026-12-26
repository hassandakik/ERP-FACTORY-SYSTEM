// Extracted from ./FactoryWorkerBonusesTab.tsx to keep that module under the source-size cap.
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

import { toIsoLocalDate } from "@/lib/format/dates";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText } from "@/i18n/catalog/factory-staff";
import { saveErrorToast } from "@/lib/saveErrorToast";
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

export function useFactoryWorkerBonusesTabState() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const recordChanges = useExistingRecordChangeAccess();
  const [workerFilter, setWorkerFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "paid">("all");
  const [payOpen, setPayOpen] = useState<BonusRecord | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<BonusRecord | null>(null);
  const addBonus = useAddWorkerBonus();
  const [payForm, setPayForm] = useState({ cashAccountId: "", paidDate: today() });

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

  const payMutation = useMutation({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      if (!payOpen) return;
      const res = await fetch(`/api/factory/worker-bonuses/${payOpen.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ cashAccountId: parseInt(payForm.cashAccountId), paidDate: payForm.paidDate }),
      });
      if (!res.ok) {
        const e = await res.json();
        throw new Error(e.message);
      }
      return res.json();
    },
    onSuccess: () => {
      toast({ title: t("factory-staff.bonusMarkedAsPaid") });
      setPayOpen(null);
      setPayForm({ cashAccountId: "", paidDate: today() });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/worker-bonuses"] });
    },
    onError: saveErrorToast(toast, { title: t("factory-staff.updateFailed") }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await fetch(`/api/factory/worker-bonuses/${id}`, { method: "DELETE", credentials: "include" });
      if (!res.ok) {
        const e = await res.json();
        throw new Error(e.message);
      }
    },
    onSuccess: () => {
      toast({ title: t("factory-staff.bonusDeleted") });
      setDeleteConfirm(null);
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/worker-bonuses"] });
    },
    onError: saveErrorToast(toast, { title: t("factory-staff.deleteFailed") }),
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
    payForm,
    payMutation,
    payOpen,
    pendingTotal,
    recordChanges,
    setDeleteConfirm,
    setPayForm,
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
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState({ workerId: "", bonusDate: today(), amount: "", notes: "" });
  const addMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/factory/worker-bonuses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          workerId: parseInt(addForm.workerId),
          bonusDate: addForm.bonusDate,
          amount: addForm.amount,
          notes: addForm.notes || null,
        }),
      });
      if (!res.ok) {
        const e = await res.json();
        throw new Error(e.message);
      }
      return res.json();
    },
    onSuccess: () => {
      toast({ title: t("factory-staff.bonusRecordedAsPending") });
      setAddOpen(false);
      setAddForm({ workerId: "", bonusDate: today(), amount: "", notes: "" });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/worker-bonuses"] });
    },
    onError: saveErrorToast(toast, { title: t("factory-staff.saveFailed") }),
  });
  return { addOpen, setAddOpen, addForm, setAddForm, addMutation };
}

export function FactoryWorkerBonusesTabDialogSection({
  addForm,
  addMutation,
  addOpen,
  setAddForm,
  setAddOpen,
  workers,
  wrapAdminAction,
}: Pick<
  ReturnType<typeof useFactoryWorkerBonusesTabState>,
  "addForm" | "addMutation" | "addOpen" | "setAddForm" | "setAddOpen" | "workers" | "wrapAdminAction"
>) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <Dialog open={addOpen} onOpenChange={setAddOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("factory-staff.addWorkerBonus")}</DialogTitle>
          <DialogDescription>{t("factory-staff.recordABonusFor")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label htmlFor="select-add-worker">{t("factory-staff.worker")}</Label>
            <Select value={addForm.workerId} onValueChange={(v) => setAddForm((f) => ({ ...f, workerId: v }))}>
              <SelectTrigger id="select-add-worker" data-testid="select-add-worker">
                <SelectValue placeholder={t("factory-staff.selectWorker")} />
              </SelectTrigger>
              <SelectContent>
                {workers.map((w) => (
                  <SelectItem key={w.id} value={String(w.id)}>
                    {w.fullName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="input-worker-bonus-date">{t("factory-staff.date2")}</Label>
              <Input
                id="input-worker-bonus-date"
                type="date"
                value={addForm.bonusDate}
                onChange={(e) => setAddForm((f) => ({ ...f, bonusDate: e.target.value }))}
                data-testid="input-worker-bonus-date"
              />
            </div>
            <div>
              <Label htmlFor="input-worker-bonus-amount">{t("factory-staff.amount")}</Label>
              <NumericInput
                id="input-worker-bonus-amount"
                placeholder="0.00"
                value={addForm.amount}
                onChange={(e) => setAddForm((f) => ({ ...f, amount: e.target.value }))}
                data-testid="input-worker-bonus-amount"
              />
            </div>
          </div>
          <div>
            <Label htmlFor="input-worker-bonus-notes">{t("factory-staff.notesOptional")}</Label>
            <BonusNotesInput addForm={addForm} setAddForm={setAddForm} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setAddOpen(false)}>
            {t("factory-staff.cancel")}
          </Button>
          <Button
            onClick={() => wrapAdminAction(() => addMutation.mutate(), t("factory-staff.creditBonus"))}
            disabled={addMutation.isPending || !addForm.workerId || !addForm.amount}
            data-testid="button-confirm-add-worker-bonus"
          >
            {addMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin me-2" /> : null}
            {t("factory-staff.saveBonus")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BonusNotesInput({
  addForm,
  setAddForm,
}: Pick<Parameters<typeof FactoryWorkerBonusesTabDialogSection>[0], "addForm" | "setAddForm">) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <Textarea
      id="input-worker-bonus-notes"
      placeholder={t("factory-staff.eGProductionBonus")}
      value={addForm.notes}
      onChange={(e) => setAddForm((f) => ({ ...f, notes: e.target.value }))}
      rows={2}
      data-testid="input-worker-bonus-notes"
    />
  );
}

async function readBonuses(workerFilter: string, statusFilter: string): Promise<BonusRecord[]> {
  const params = new URLSearchParams();
  if (workerFilter !== "all") params.set("workerId", workerFilter);
  if (statusFilter !== "all") params.set("status", statusFilter);
  const res = await fetch(`/api/factory/worker-bonuses?${params}`, { credentials: "include" });
  if (!res.ok) throw new Error(factoryStaffText("factory-staff.failed"));
  return res.json();
}
