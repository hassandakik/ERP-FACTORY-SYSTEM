// Extracted from ./useERPRunPayrollStateModel.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { usePayrollRunTab } from "@/pages/payroll/payrollTabs";
import type {
  Employee,
  LedgerAccount,
  PayrollRun,
  PreviewItem,
  SalaryAdvance,
  WorkerDeductionRow,
  WorkerGroup,
} from "./types";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
export function useERPRunPayrollWorkflowState() {
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const { formatAmount } = useCurrencyContext();
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;

  const [activeTab, setActiveTab] = usePayrollRunTab(); // Run / History in ?tab=

  // ── Step 1: worker selection ──────────────────────────────────────────────
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedGroups, setExpandedGroups] = useState<Record<number | string, boolean>>({});
  const [selectedWorkers, setSelectedWorkers] = useState<Set<number>>(new Set());

  // ── Step 2: preview / draft ───────────────────────────────────────────────
  const [step, setStep] = useState<1 | 2>(1);
  const [previewItems, setPreviewItems] = useState<PreviewItem[]>([]);
  const [previewDate, setPreviewDate] = useState(toIsoLocalDate(new Date()));
  const [previewNotes, setPreviewNotes] = useState("");

  // ── History: pay dialog ───────────────────────────────────────────────────
  const [payDialogRun, setPayDialogRun] = useState<PayrollRun | null>(null);
  const [payAccountId, setPayAccountId] = useState("");
  const [deleteRunId, setDeleteRunId] = useState<number | null>(null);
  const [undoRunId, setUndoRunId] = useState<number | null>(null);

  // ── Queries ───────────────────────────────────────────────────────────────
  const { data: currentUser } = useQuery<{ role?: string }>({ queryKey: [API.auth.me.path] });
  const isDeveloper = hasRolePermission(currentUser?.role, "system.developer");

  const { data: allEmployees, isLoading: empLoading } = useQuery<Employee[]>({
    queryKey: [API.employees.list.path, companyId],
  });

  const { data: workerGroupsRaw = [], isLoading: groupsLoading } = useQuery<WorkerGroup[]>({
    queryKey: ["/api/worker-groups/with-members", companyId],
    queryFn: async () => {
      const res = await fetch("/api/worker-groups/with-members", { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
  });

  const { data: ledgerAccounts = [] } = useQuery<LedgerAccount[]>({
    queryKey: [API.ledgerAccounts.picker.path, companyId],
    queryFn: async () => {
      const res = await fetch(API.ledgerAccounts.picker.path, { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
  });

  const { data: salaryAdvances = [] } = useQuery<SalaryAdvance[]>({
    queryKey: ["/api/salary-advances", companyId],
    queryFn: async () => {
      const res = await fetch("/api/salary-advances", { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
  });

  const { data: workerDeductionsRaw = [] } = useQuery<WorkerDeductionRow[]>({
    queryKey: ["/api/payroll/worker-deductions", companyId],
    queryFn: async () => {
      const res = await fetch(`/api/payroll/worker-deductions?companyId=${companyId}`, { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!companyId,
  });

  const { data: payrollRuns = [], isLoading: runsLoading } = useQuery<PayrollRun[]>({
    queryKey: ["/api/payroll/runs", companyId],
    queryFn: async () => {
      if (!companyId) return [];
      const res = await fetch(`/api/payroll/runs?companyId=${companyId}`, { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!companyId,
  });
  return {
    toast,
    recordChanges,
    formatAmount,
    selectedCompany,
    activeTab,
    setActiveTab,
    searchQuery,
    setSearchQuery,
    expandedGroups,
    setExpandedGroups,
    selectedWorkers,
    setSelectedWorkers,
    step,
    setStep,
    previewItems,
    setPreviewItems,
    previewDate,
    setPreviewDate,
    previewNotes,
    setPreviewNotes,
    payDialogRun,
    setPayDialogRun,
    payAccountId,
    setPayAccountId,
    deleteRunId,
    setDeleteRunId,
    undoRunId,
    setUndoRunId,
    isDeveloper,
    allEmployees,
    empLoading,
    workerGroupsRaw,
    groupsLoading,
    ledgerAccounts,
    salaryAdvances,
    workerDeductionsRaw,
    payrollRuns,
    runsLoading,
  };
}
