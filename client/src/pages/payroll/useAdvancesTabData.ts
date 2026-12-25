// Extracted from ./useAdvancesTabState.tsx
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { format } from "date-fns";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { queryClient } from "@/lib/queryClient";
import { readCompleteWorkerDeductions } from "@/lib/readCompleteWorkerDeductions";
import { getApiRequest } from "@/lib/factoryApi";
import { useAppMode } from "@/contexts/AppModeContext";
import { useAuthenticatedUser } from "@/app/useAuthenticatedUser";
import type { Employee } from "@shared/schema";
import {
  type DeductionFormData,
  deductionSchema,
  type SalaryAdvance,
  type SalaryAdvanceFormData,
  salaryAdvanceSchema,
} from "./payrollSchemas";
import { emptyWorkerDeduction, workerDeductionSchema, type WorkerDeductionFormData } from "./AddWorkerDeductionDialog";
import { payrollText as t } from "@/i18n/catalog/payroll";

interface AdvanceRepayment {
  id: number;
  workerName?: string;
  employeeId?: number;
  payrollMonth?: string;
  deductionAmount?: string;
  advanceRemaining?: string;
  createdAt?: string;
}

interface WorkerDeductionEntry {
  id: number;
  workerId: number;
  workerName?: string;
  deductionDate?: string;
  reason?: string | null;
  amount?: string;
  applied?: boolean;
}

/** Every worker deduction for the company; a partial (paged) list is refused. */
async function fetchWorkerDeductions({
  factory,
  base,
  companyId,
  signal,
}: {
  factory: boolean;
  base: string;
  companyId: number | undefined;
  signal: AbortSignal;
}): Promise<WorkerDeductionEntry[]> {
  if (!companyId) return [];
  if (factory) return readCompleteWorkerDeductions<WorkerDeductionEntry>(companyId, signal);
  const res = await fetch(`${base}?companyId=${companyId}`, {
    credentials: "include",
    signal,
  });
  if (!res.ok || res.headers.get("X-Has-More") === "true")
    throw new Error("Complete worker deductions are unavailable");
  return res.json();
}

export function useAdvancesTabData() {
  const appMode = useAppMode();
  const { user } = useAuthenticatedUser();
  const recordChanges = useExistingRecordChangeAccess();
  const canCreateAdvance = recordChanges.canCreate("POST", "/api/salary-advances");
  const canReassignAdvance =
    recordChanges.allowed && ["Admin", "Owner", "Developer"].includes(user?.currentRole ?? user?.role ?? "");
  const modeApiRequest = getApiRequest(appMode);
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const { formatDisplayDate } = useDateFormat();
  const { formatAmount } = useCurrencyContext();

  const [advanceDialogOpen, setAdvanceDialogOpen] = useState(false);
  const [deductionDialogOpen, setDeductionDialogOpen] = useState(false);
  const [selectedAdvance, setSelectedAdvance] = useState<SalaryAdvance | null>(null);
  const [reassignTarget, setReassignTarget] = useState<SalaryAdvance | null>(null);
  const [showPaid, setShowPaid] = useState(false);
  const [workerFilter, setWorkerFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [addWorkerDeductionDialogOpen, setAddWorkerDeductionDialogOpen] = useState(false);

  const { data: workerStaff = [] } = useQuery<Employee[]>({
    queryKey: ["/api/payroll/employees-with-balances", selectedCompany?.id],
    enabled: !!selectedCompany,
    select: (data) => data.filter((e) => e.employeeType === "Worker"),
  });

  const { data: salaryAdvances = [], isLoading: advancesLoading } = useQuery<SalaryAdvance[]>({
    queryKey: ["/api/salary-advances", selectedCompany?.id],
    enabled: !!selectedCompany,
  });

  const { data: repayments = [], isLoading: repaymentsLoading } = useQuery<AdvanceRepayment[]>({
    queryKey: ["/api/salary-advance-deductions", selectedCompany?.id],
    enabled: !!selectedCompany,
  });

  const workerDeductionsBase =
    appMode === "factory" ? "/api/factory/worker-deductions" : "/api/payroll/worker-deductions";
  const {
    data: workerDeductionsData = [],
    isLoading: deductionsLoading,
    isError: deductionsFailed,
    error: deductionsError,
  } = useQuery<WorkerDeductionEntry[]>({
    queryKey: [workerDeductionsBase, selectedCompany?.id],
    queryFn: ({ signal }) =>
      fetchWorkerDeductions({
        factory: appMode === "factory",
        base: workerDeductionsBase,
        companyId: selectedCompany?.id,
        signal,
      }),
    enabled: !!selectedCompany,
  });

  const workerDeductions = deductionsFailed ? [] : workerDeductionsData;

  const advanceForm = useForm<SalaryAdvanceFormData>({
    resolver: zodResolver(salaryAdvanceSchema),
    defaultValues: {
      employeeId: "",
      amount: "",
      advanceDate: new Date(),
      notes: "",
      isOpeningBalance: false,
    },
  });

  const deductionForm = useForm<DeductionFormData>({
    resolver: zodResolver(deductionSchema),
    defaultValues: {
      deductionAmount: "",
      payrollMonth: format(new Date(), "yyyy-MM"),
    },
  });

  const addWorkerDeductionForm = useForm<WorkerDeductionFormData>({
    resolver: zodResolver(workerDeductionSchema),
    mode: "onTouched",
    defaultValues: emptyWorkerDeduction(),
  });

  const advanceMutation = useMutation({
    mutationFn: async (data: SalaryAdvanceFormData) => {
      return await modeApiRequest("POST", "/api/salary-advances", {
        employeeId: parseInt(data.employeeId),
        amount: data.amount,
        advanceDate: format(data.advanceDate, "yyyy-MM-dd"),
        cashAccountId: data.isOpeningBalance ? undefined : parseInt(data.cashAccountId || "0"),
        notes: data.notes,
        isOpeningBalance: data.isOpeningBalance,
      });
    },
    onSuccess: () => {
      toast({ title: t("payroll.created"), description: t("payroll.salaryAdvanceCreated") });
      void queryClient.invalidateQueries({ queryKey: ["/api/salary-advances", selectedCompany?.id] });
      void queryClient.invalidateQueries({ queryKey: ["/api/stats/net-profit"] });
      setAdvanceDialogOpen(false);
      advanceForm.reset();
    },
    onError: (error: Error) => {
      toast({ title: t("payroll.saveFailed"), description: error.message, variant: "destructive" });
    },
  });
  const advancePermissions = { recordChanges, canCreateAdvance, canReassignAdvance };
  return {
    appMode,
    ...advancePermissions,
    modeApiRequest,
    selectedCompany,
    toast,
    formatDisplayDate,
    formatAmount,
    advanceDialogOpen,
    setAdvanceDialogOpen,
    deductionDialogOpen,
    setDeductionDialogOpen,
    selectedAdvance,
    setSelectedAdvance,
    reassignTarget,
    setReassignTarget,
    showPaid,
    setShowPaid,
    workerFilter,
    setWorkerFilter,
    statusFilter,
    setStatusFilter,
    addWorkerDeductionDialogOpen,
    setAddWorkerDeductionDialogOpen,
    workerStaff,
    salaryAdvances,
    advancesLoading,
    repayments,
    repaymentsLoading,
    workerDeductionsBase,
    workerDeductions,
    deductionsLoading,
    deductionsFailed,
    deductionsError,
    advanceForm,
    deductionForm,
    addWorkerDeductionForm,
    advanceMutation,
  };
}
