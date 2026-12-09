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
import type { WorkerDeductionFormData } from "./AddWorkerDeductionDialog";

import { toIsoLocalDate } from "@/lib/format/dates";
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

  const { data: repayments = [], isLoading: repaymentsLoading } = useQuery<
    {
      id: number;
      workerName?: string;
      employeeId?: number;
      payrollMonth?: string;
      deductionAmount?: string;
      advanceRemaining?: string;
      createdAt?: string;
    }[]
  >({
    queryKey: ["/api/salary-advance-deductions", selectedCompany?.id],
    enabled: !!selectedCompany,
  });

  const workerDeductionsBase =
    appMode === "factory" ? "/api/factory/worker-deductions" : "/api/payroll/worker-deductions";
  const { data: workerDeductions = [], isLoading: deductionsLoading } = useQuery<
    {
      id: number;
      workerId: number;
      workerName?: string;
      deductionDate?: string;
      reason?: string | null;
      amount?: string;
      applied?: boolean;
    }[]
  >({
    queryKey: [workerDeductionsBase, selectedCompany?.id],
    queryFn: async () => {
      if (!selectedCompany?.id) return [];
      const res = await fetch(`${workerDeductionsBase}?companyId=${selectedCompany.id}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch worker deductions");
      return res.json();
    },
    enabled: !!selectedCompany,
  });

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
    defaultValues: {
      workerId: "",
      amount: "",
      reason: "",
      deductionDate: toIsoLocalDate(new Date()),
    },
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
      toast({ title: "Created", description: "Salary advance created successfully" });
      queryClient.invalidateQueries({ queryKey: ["/api/salary-advances", selectedCompany?.id] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats/net-profit"] });
      setAdvanceDialogOpen(false);
      advanceForm.reset();
    },
    onError: (error: Error) => {
      toast({ title: "Save failed", description: error.message, variant: "destructive" });
    },
  });
  return {
    appMode,
    recordChanges,
    canCreateAdvance,
    canReassignAdvance,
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
    advanceForm,
    deductionForm,
    addWorkerDeductionForm,
    advanceMutation,
  };
}
