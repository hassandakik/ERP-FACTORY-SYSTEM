import { useBulkAdvanceForm } from "./useBulkAdvanceForm";
import { useCashAdjustment } from "./useCashAdjustment";
// Extracted from ./useAdvancesModel.tsx to keep that module under the source-size cap.
import { useSaveAction } from "@/hooks/use-save-action";
import { assertRecordChange } from "../utils";
import { useState } from "react";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { FactoryWorker } from "@shared/schema";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { AdvanceRecord, AuditAdvance, CashAccount } from "../types";

import { toIsoLocalDate } from "@/lib/format/dates";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, factoryPayrollText } from "@/i18n/catalog/factory-payroll";
export function wasHandledGlobally(error: unknown): boolean {
  return typeof error === "object" && error !== null && "_handledGlobally" in error && error._handledGlobally === true;
}

/** Reads one of the advances endpoints, failing with the server's own reason. */
export async function readAdvances<T>(url: string): Promise<T> {
  const res = await fetch(url, { credentials: "include" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.message || factoryPayrollText("factory-payroll.failedToLoadAdvances"));
  return body;
}

export function useAdvancesDataModel() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const { selectedCompany } = useCompany();
  const keyOf = (url: string, ...parts: unknown[]) => companyQueryKey(url, selectedCompany?.id, ...parts);
  const { formatDisplayDate } = useDateFormat();
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();

  const [addOpen, setAddOpen] = useState(false);
  const [postAccountingOpen, setPostAccountingOpen] = useState(false);
  const [postCashAccountId, setPostCashAccountId] = useState("");
  const [filterWorker, setFilterWorker] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [deleteTarget, setDeleteTarget] = useState<AdvanceRecord | null>(null);
  const [reverseTarget, setReverseTarget] = useState<AdvanceRecord | null>(null);

  // Bulk selection state
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkCashAccountId, setBulkCashAccountId] = useState("");

  const [form, setForm] = useState({
    workerId: "",
    advanceDate: toIsoLocalDate(new Date()),
    amount: "",
    cashAccountId: "",
    notes: "",
    repaymentType: "salary_deduction" as string,
  });

  const bulkAdvance = useBulkAdvanceForm();

  const {
    data: advances,
    isLoading,
    isError: advancesFailed,
    refetch: refetchAdvances,
  } = useQuery<AdvanceRecord[]>({
    queryKey: keyOf("/api/factory/advances", filterStatus),
    queryFn: () => readAdvances(`/api/factory/advances${filterStatus === "all" ? "" : `?status=${filterStatus}`}`),
  });

  const { data: workers } = useQuery<FactoryWorker[]>({
    queryKey: keyOf("/api/factory/workers?active=true"),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const { data: cashAccounts } = useQuery<CashAccount[]>({
    queryKey: keyOf("/api/factory/cash-accounts"),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const {
    data: unvouchered,
    isLoading: unvoucheredLoading,
    isError: unvoucheredFailed,
    refetch: refetchUnvouchered,
  } = useQuery<AdvanceRecord[]>({
    queryKey: keyOf("/api/factory/advances/unvouchered"),
    queryFn: () => readAdvances("/api/factory/advances/unvouchered"),
    enabled: postAccountingOpen,
  });

  const postAccountingMutation = useSaveAction({
    mutationFn: async (data: { cashAccountId: number }) => {
      assertRecordChange(recordChanges);
      const res = await apiRequest("POST", "/api/factory/advances/post-accounting", data);
      return res.json();
    },
    invalidate: [["/api/factory/advances"], ["/api/factory/advances/unvouchered"]],
    success: (data) => ({
      title: t("factory-payroll.accountingPosted"),
      description: t("factory-payroll.advanceSPostedSuccessfully", { posted: String(data.posted) }),
    }),
    onSaved: () => {
      setPostAccountingOpen(false);
      setPostCashAccountId("");
    },
    errorTitle: t("factory-payroll.saveFailed"),
  });

  const [repayByMonthOpen, setRepayByMonthOpen] = useState(false);
  const [repayByMonthForm, setRepayByMonthForm] = useState({
    repaymentDate: "",
    cashAccountId: "",
  });
  const [repayByMonthExpanded, setRepayByMonthExpanded] = useState<Set<string>>(new Set());
  const [repayingMonth, setRepayingMonth] = useState<string | null>(null);
  const [confirmRepay, setConfirmRepay] = useState<{
    monthKey: string;
    monthLabel: string;
    items: AdvanceRecord[];
    total: number;
  } | null>(null);

  const repayByMonthMutation = useMutation({
    mutationFn: async (month: string) => {
      assertRecordChange(recordChanges);
      const res = await apiRequest("POST", "/api/factory/advances/repay-by-month", {
        month,
        repaymentDate: repayByMonthForm.repaymentDate,
        cashAccountId: parseInt(repayByMonthForm.cashAccountId),
      });
      return { ...(await res.json()), month };
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/advances"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/advance-repayments"] });
      toast({
        title: t("factory-payroll.repaymentsRecorded"),
        description: t("factory-payroll.advanceSRepaidTotal", {
          repaid: String(data.repaid),
          total: String(parseFloat(data.total).toFixed(2)),
        }),
      });
      setRepayingMonth(null);
    },
    onError: (err: Error) => {
      setRepayingMonth(null);
      if (wasHandledGlobally(err)) return;
      toast({ title: t("factory-payroll.saveFailed"), description: err.message, variant: "destructive" });
    },
  });

  const cashAdjustment = useCashAdjustment(recordChanges);

  const [repayAuditOpen, setRepayAuditOpen] = useState(false);
  const [repayAuditForm, setRepayAuditForm] = useState({ cashAccountId: "", repaymentDate: "" });

  interface AuditResult {
    advances: AuditAdvance[];
    summary: { total: number; ok: number; missingVoucher: number; noRepayment: number };
  }

  const {
    data: auditData,
    isLoading: auditLoading,
    isError: auditFailed,
    refetch: refetchAudit,
  } = useQuery<AuditResult>({
    queryKey: keyOf("/api/factory/advances/repayment-audit"),
    queryFn: () => readAdvances("/api/factory/advances/repayment-audit"),
    enabled: repayAuditOpen,
    staleTime: 15000,
    refetchOnMount: true,
  });

  const { data: auditCashBalance } = useQuery<{ balance: string; name: string }>({
    queryKey: keyOf("/api/factory/cash-account-balance", repayAuditForm.cashAccountId),
    queryFn: () => readAdvances(`/api/factory/cash-account-balance/${repayAuditForm.cashAccountId}`),
    enabled: !!repayAuditForm.cashAccountId && repayAuditOpen,
    staleTime: 15000,
    refetchOnMount: true,
  });
  return {
    ...bulkAdvance,
    ...cashAdjustment,
    addOpen,
    advances,
    advancesFailed,
    refetchAdvances,
    auditFailed,
    unvoucheredFailed,
    refetchUnvouchered,
    keyOf,
    auditCashBalance,
    auditData,
    auditLoading,
    bulkCashAccountId,
    cashAccounts,
    confirmRepay,
    deleteTarget,
    filterStatus,
    filterWorker,
    form,
    formatDisplayDate,
    isLoading,
    postAccountingMutation,
    postAccountingOpen,
    postCashAccountId,
    recordChanges,
    refetchAudit,
    repayAuditForm,
    repayAuditOpen,
    repayByMonthExpanded,
    repayByMonthForm,
    repayByMonthMutation,
    repayByMonthOpen,
    repayingMonth,
    reverseTarget,
    selectedIds,
    setAddOpen,
    setBulkCashAccountId,
    setConfirmRepay,
    setDeleteTarget,
    setFilterStatus,
    setFilterWorker,
    setForm,
    setPostAccountingOpen,
    setPostCashAccountId,
    setRepayAuditForm,
    setRepayAuditOpen,
    setRepayByMonthExpanded,
    setRepayByMonthForm,
    setRepayByMonthOpen,
    setRepayingMonth,
    setReverseTarget,
    setSelectedIds,
    toast,
    unvouchered,
    unvoucheredLoading,
    workers,
  };
}
