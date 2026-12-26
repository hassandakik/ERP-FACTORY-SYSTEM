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
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useFormatters } from "@/lib/format/useFormatters";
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
  type StatementRow,
} from "./FactoryEmployeeDetailTypes";

import { API } from "@/lib/api/endpoints";
import { invalidateFactoryEmployee } from "./factoryEmployeeDetailQueries";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText } from "@/i18n/catalog/factory-staff";
export function useFactoryEmployeeDetailData() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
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
  const { formatDateOrDash: formatDate } = useFormatters();

  // State for dialogs
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    firstName: "",
    lastName: "",
    department: "",
    phone: "",
    monthlySalary: "",
  });

  // Queries
  const {
    data: employee,
    isLoading: empLoading,
    error: empError,
    refetch: refetchEmployee,
  } = useQuery<Employee>({
    queryKey: companyQueryKey(API.factory.employees.path, selectedCompany?.id, employeeId),
    queryFn: async () => {
      const res = await factoryApiRequest("GET", `/api/factory/employees/${employeeId}`);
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
      return res.json();
    },
    enabled: Boolean(selectedCompany?.id) && !!employeeId,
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
  const visibleDetailTabs: EmployeeDetailTab[] = visibleEmployeeTabs(showAdvancesTab, showAttendanceTab);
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
        toast({
          title: t("factory-staff.printFailed"),
          description: t("factory-staff.allowPopUpsTo"),
          variant: "destructive",
        });
      }
      return;
    }
    setExportBusy(true);
    try {
      if (format === "excel") await exportPeopleTableExcel(viewingSpec);
      else await exportPeopleTablePdf(viewingSpec);
    } catch (error) {
      toast({
        title: t("factory-staff.exportFailed"),
        description: error instanceof Error ? error.message : t("factory-staff.pleaseTryAgain"),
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
      return res.json();
    },
    onSuccess: () => {
      invalidateFactoryEmployee(selectedCompany?.id, employeeId);
      toast({ title: t("factory-staff.employeeUpdated") });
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
    employee,
    empLoading,
    empError,
    refetchEmployee,
    statement,
    stmtLoading,
    stmtError,
    refetchStatement,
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

function visibleEmployeeTabs(
  showAdvancesTab: boolean,
  showAttendanceTab: boolean
): ("profile" | "statement" | "advances" | "attendance")[] {
  return [
    "profile",
    "statement",
    ...(showAdvancesTab ? (["advances"] as const) : []),
    ...(showAttendanceTab ? (["attendance"] as const) : []),
  ];
}

function employeeStatementSpec(
  employee: Employee,
  statementRows: StatementRow[],
  formatDate: (date: string) => string
): PeopleExportSpec<StatementRow> {
  const fullName = `${employee.firstName} ${employee.lastName}`;
  return {
    title: factoryStaffText("factory-staff.employeeStatement"),
    fileStem: `${fullName} statement`,
    subtitle: [employee.code, fullName].filter(Boolean).join(" · "),
    columns: [
      { header: factoryStaffText("factory-staff.date2"), width: 14, value: (row) => formatDate(row.voucherDate) },
      { header: factoryStaffText("factory-staff.voucher2"), width: 16, value: (row) => row.voucherNumber },
      {
        header: factoryStaffText("factory-staff.description"),
        width: 40,
        value: (row) => row.narration || row.description || "",
      },
      {
        header: factoryStaffText("factory-staff.deposit"),
        type: "money",
        value: (row) => (row.credit > 0 ? row.credit : null),
      },
      {
        header: factoryStaffText("factory-staff.withdrawal"),
        type: "money",
        value: (row) => (row.debit > 0 ? row.debit : null),
      },
      { header: factoryStaffText("factory-staff.balance"), type: "money", value: (row) => row.balance },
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
