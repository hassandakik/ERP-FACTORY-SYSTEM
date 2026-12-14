import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
// Extracted from ./useFactoryEmployeeDetailState.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { ClientErrorLike } from "@/lib/clientError";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { useLocation, useRoute } from "wouter";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import type { FactoryMyAccess } from "@shared/apiTypes";
import {
  projectPeopleReport,
  exportPeopleTableExcel,
  exportPeopleTablePdf,
  printPeopleTable,
  type PeopleExportSpec,
} from "@/pages/factory/people/peopleExport";
import {
  EMPLOYEE_DETAIL_TABS,
  type EmployeeDetailTab,
  type Employee,
  type LedgerAccount,
  type StatementRow,
} from "./FactoryEmployeeDetailTypes";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
export function useFactoryEmployeeDetailData() {
  const exportProjection = useUsdReportProjection();
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const { data: currentUser } = useQuery<{ role?: string }>({ queryKey: [API.auth.me.path] });
  const isDeveloper = hasRolePermission(currentUser?.role, "system.developer");
  const [, navigate] = useLocation();
  useEscapeToParent("/factory/payroll-hub?section=employees");
  const [, params] = useRoute("/factory/employees/:id");
  const employeeId = params?.id ? parseInt(params.id) : null;
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const recordChanges = useExistingRecordChangeAccess();
  const { formatDisplayDate } = useDateFormat();

  const formatDate = (val: string | Date | null | undefined) => {
    if (!val) return "—";
    try {
      return formatDisplayDate(val instanceof Date ? val : new Date(val));
    } catch {
      return "—";
    }
  };

  // State for dialogs
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    firstName: "",
    lastName: "",
    department: "",
    phone: "",
    monthlySalary: "",
  });

  // Deposit form
  const [depositOpen, setDepositOpen] = useState(false);
  const [depositAmount, setDepositAmount] = useState("");
  const [depositDate, setDepositDate] = useState(toIsoLocalDate(new Date()));
  const [depositNotes, setDepositNotes] = useState("");
  const [depositEffectiveDate, setDepositEffectiveDate] = useState("");

  // Withdrawal form
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawDate, setWithdrawDate] = useState(toIsoLocalDate(new Date()));
  const [withdrawNotes, setWithdrawNotes] = useState("");
  const [withdrawCashAccountId, setWithdrawCashAccountId] = useState("");

  // Queries
  const {
    data: employee,
    isLoading: empLoading,
    error: empError,
  } = useQuery<Employee>({
    queryKey: companyQueryKey(API.factory.employees.path, selectedCompany?.id, employeeId),
    queryFn: async () => {
      const res = await factoryApiRequest("GET", `/api/factory/employees/${employeeId}`);
      if (!res.ok) throw new Error("Employee not found");
      return res.json();
    },
    enabled: Boolean(selectedCompany?.id) && !!employeeId,
  });
  const {
    data: statement,
    isLoading: stmtLoading,
    isError: stmtError,
    refetch: refetchStatement,
  } = useQuery<{ employee: Employee; rows: StatementRow[] }>({
    queryKey: companyQueryKey(API.factory.employees.path, selectedCompany?.id, employeeId, "statement"),
    queryFn: async () => {
      const res = await factoryApiRequest("GET", `/api/factory/employees/${employeeId}/statement`);
      if (!res.ok) throw new Error("Failed to fetch statement");
      return res.json();
    },
    enabled: Boolean(selectedCompany?.id) && !!employeeId,
  });

  const { data: cashAccounts = [] } = useQuery<LedgerAccount[]>({
    queryKey: companyQueryKey(API.ledgerAccounts.pickerWithHidden.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch(API.ledgerAccounts.pickerWithHidden.path, { credentials: "include" });
      if (!res.ok) return [];
      const data = await res.json();
      return (data || []).filter(
        (a: LedgerAccount) => a.accountType === "Cash" || a.accountType?.toLowerCase().includes("cash")
      );
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  // Tabs reuse the Employees hub access keys for Advances and Attendance.
  const { data: myAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 5 * 60000,
  });
  const accessReady = myAccess?.companyId === selectedCompany?.id;
  const hiddenTabs = accessReady && myAccess?.hasFactoryAccess === true ? myAccess.hiddenCostFields : null;
  const showAdvancesTab = hiddenTabs !== null && !hiddenTabs.includes("hide_tab_employees_advances");
  const showAttendanceTab = hiddenTabs !== null && !hiddenTabs.includes("hide_tab_employees_attendance");
  const visibleDetailTabs: EmployeeDetailTab[] = [
    "profile",
    "statement",
    ...(showAdvancesTab ? (["advances"] as const) : []),
    ...(showAttendanceTab ? (["attendance"] as const) : []),
  ];
  const [requestedTab, setRequestedTab] = useHubQueryState<EmployeeDetailTab>({
    key: "tab",
    // Until access loads, keep a deep-linked tab instead of stripping it.
    allowedValues: accessReady ? visibleDetailTabs : EMPLOYEE_DETAIL_TABS,
    knownValues: EMPLOYEE_DETAIL_TABS,
    defaultValue: "statement",
    omitDefault: true,
  });
  const activeTab = visibleDetailTabs.includes(requestedTab) ? requestedTab : "statement";
  const [exportBusy, setExportBusy] = useState(false);

  const statementRows = statement?.rows ?? [];
  const exportStatement = async (format: "excel" | "pdf" | "print") => {
    if (!employee) return;
    const spec = employeeStatementSpec(employee, statementRows, formatDate);
    const viewingSpec = projectPeopleReport(spec, exportProjection);
    if (format === "print") {
      if (!printPeopleTable(viewingSpec)) {
        toast({ title: "Print failed", description: "Allow pop-ups to print.", variant: "destructive" });
      }
      return;
    }
    setExportBusy(true);
    try {
      if (format === "excel") await exportPeopleTableExcel(viewingSpec);
      else await exportPeopleTablePdf(viewingSpec);
    } catch (error) {
      toast({
        title: "Export failed",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setExportBusy(false);
    }
  };

  // Mutations
  const updateMutation = useMutation({
    mutationFn: async (data: typeof editForm) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await factoryApiRequest("PATCH", `/api/factory/employees/${employeeId}`, data);
      if (!res.ok) {
        const e = await res.json();
        throw new Error(e.message);
      }
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey(API.factory.employees.path, selectedCompany?.id, employeeId),
      });
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey(API.factory.employees.path, selectedCompany?.id),
      });
      toast({ title: "Employee updated" });
      setEditOpen(false);
    },
    onError: (e: ClientErrorLike) => {
      if (e?._handledGlobally) return;
      toast({ variant: "destructive", title: e.message });
    },
  });
  return {
    wrapAdminAction,
    AdminDialog,
    isDeveloper,
    navigate,
    employeeId,
    toast,
    selectedCompany,
    recordChanges,
    formatDate,
    editOpen,
    setEditOpen,
    editForm,
    setEditForm,
    depositOpen,
    setDepositOpen,
    depositAmount,
    setDepositAmount,
    depositDate,
    setDepositDate,
    depositNotes,
    setDepositNotes,
    depositEffectiveDate,
    setDepositEffectiveDate,
    withdrawOpen,
    setWithdrawOpen,
    withdrawAmount,
    setWithdrawAmount,
    withdrawDate,
    setWithdrawDate,
    withdrawNotes,
    setWithdrawNotes,
    withdrawCashAccountId,
    setWithdrawCashAccountId,
    employee,
    empLoading,
    empError,
    statement,
    stmtLoading,
    stmtError,
    refetchStatement,
    cashAccounts,
    showAdvancesTab,
    showAttendanceTab,
    setRequestedTab,
    activeTab,
    exportBusy,
    statementRows,
    exportStatement,
    updateMutation,
  };
}

function employeeStatementSpec(
  employee: Employee,
  statementRows: StatementRow[],
  formatDate: (date: string) => string
): PeopleExportSpec<StatementRow> {
  const fullName = `${employee.firstName} ${employee.lastName}`;
  return {
    title: "Employee Statement",
    fileStem: `${fullName} statement`,
    subtitle: [employee.code, fullName].filter(Boolean).join(" · "),
    columns: [
      { header: "Date", width: 14, value: (row) => formatDate(row.voucherDate) },
      { header: "Voucher", width: 16, value: (row) => row.voucherNumber },
      { header: "Description", width: 40, value: (row) => row.narration || row.description || "" },
      { header: "Deposit", type: "money", value: (row) => (row.credit > 0 ? row.credit : null) },
      { header: "Withdrawal", type: "money", value: (row) => (row.debit > 0 ? row.debit : null) },
      { header: "Balance", type: "money", value: (row) => row.balance },
    ],
    rows: statementRows,
    footer: [
      "TOTAL",
      "",
      "",
      statementRows.reduce((sum, row) => sum + (row.credit > 0 ? row.credit : 0), 0),
      statementRows.reduce((sum, row) => sum + (row.debit > 0 ? row.debit : 0), 0),
      statementRows.length ? statementRows[statementRows.length - 1].balance : null,
    ],
  };
}
