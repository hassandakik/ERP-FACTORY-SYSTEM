// Extracted from ./FactoryEmployeePayrollTab.tsx to keep that module under the source-size cap.
import { formatFixed } from "@/lib/format";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useToast } from "@/hooks/use-toast";
import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { readEmployeeDirectory } from "../employees/readEmployeeDirectory";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, factoryPayrollText } from "@/i18n/catalog/factory-payroll";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";
interface Employee {
  id: number;
  code: string;
  firstName: string;
  lastName: string;
  monthlySalary: string;
  currentBalance: string;
  department: string | null;
  active: boolean;
  employeeType: string;
}

interface PayrollPreview {
  employeeId: number;
  employeeName: string;
  department: string | null;
  monthlySalary: string;
  daysInMonth: number;
  presentDays: number;
  halfDays: number;
  absentDays: number;
  totalMarkedDays: number;
  calculatedPay: string;
  outstandingAdvance: string;
  deduction: string;
  netPay: string;
}

const today = () => toIsoLocalDate(new Date());

const currentMonthStart = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
};

const currentMonthEnd = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()).padStart(2, "0")}`;
};

const payrollSchema = z.object({
  startDate: z.string(),
  endDate: z.string(),
  payDate: z.string(),
  effectiveDate: z.string(),
  notes: z.string(),
  /** Typed salary and deduction by employee id. */
  amounts: z.record(z.string(), z.string()),
  deductions: z.record(z.string(), z.string()),
});
type PayrollRun = z.infer<typeof payrollSchema>;

const startingPayroll = (): PayrollRun => ({
  startDate: currentMonthStart(),
  endDate: currentMonthEnd(),
  payDate: today(),
  effectiveDate: "",
  notes: "",
  amounts: {},
  deductions: {},
});

function groupEmployeesByDepartment(employees: Employee[]) {
  const map: Record<string, Employee[]> = {};
  for (const e of employees) {
    const dept = e.department || factoryPayrollText("factory-payroll.noDepartment");
    if (!map[dept]) map[dept] = [];
    map[dept].push(e);
  }
  return map;
}

/** The salaries for a period, read when the user asks for them. */
function usePayrollPreviewQuery(companyId: number | undefined, startDate: string, endDate: string) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return useQuery<{ preview: PayrollPreview[] }>({
    queryKey: companyQueryKey("/api/factory/employee-payroll-preview", companyId, startDate, endDate),
    queryFn: createQueryFn({ startDate, endDate, t }),
    enabled: false,
    // The screen says why it failed; the general notice would replace that message.
    meta: { silent: true },
  });
}

export function useFactoryEmployeePayrollTabState() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const [payrollOpen, setPayrollOpen] = useState(false);
  const payrollForm = useFormDialogForm(payrollSchema, startingPayroll());
  const [startDate, endDate, amounts, deductions] = payrollForm.watch([
    "startDate",
    "endDate",
    "amounts",
    "deductions",
  ]);
  const [previewRows, setPreviewRows] = useState<Record<number, PayrollPreview>>({});
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);
  const { employeesData, employees, listComplete, isLoading, isError, refetch } =
    usePayrollEmployeeDirectory(selectedCompany);
  const { isLoading: previewLoading, refetch: refetchPreview } = usePayrollPreviewQuery(
    selectedCompany?.id,
    startDate,
    endDate
  );

  useEffect(() => {
    setPreviewRows({});
    payrollForm.setValue("amounts", {});
    payrollForm.setValue("deductions", {});
    setPayrollOpen(false);
  }, [selectedCompany?.id, payrollForm]);

  const loadPreview = async () => {
    if (!selectedCompany?.id) return;
    const { data, error } = await refetchPreview();
    if (error) {
      toast({ title: t("factory-payroll.previewFailed"), description: error.message, variant: "destructive" });
      return;
    }
    const preview = data?.preview || [];
    const { rows, initialAmounts, initialDeductions } = indexPayrollPreview(preview);
    setPreviewRows(rows);
    payrollForm.setValue("amounts", initialAmounts);
    payrollForm.setValue("deductions", initialDeductions);
  };

  const openPayroll = async () => {
    await loadPreview();
    setPayrollOpen(true);
  };

  const getNet = useCallback(
    (empId: number) => {
      const sal = parseFloat(amounts[empId] || "0") || 0;
      const ded = parseFloat(deductions[empId] || "0") || 0;
      return Math.max(0, sal - ded);
    },
    [amounts, deductions]
  );

  const totalNet = useMemo(() => employees.reduce((s, e) => s + getNet(e.id), 0), [employees, getNet]);

  const payrollMutation = useSaveAction({
    mutationFn: async (run: PayrollRun) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const deposits = employees
        .map((e) => ({
          employeeId: e.id,
          amount: parseFloat(run.amounts[e.id] || "0") || 0,
          deduction: parseFloat(run.deductions[e.id] || "0") || 0,
        }))
        .filter((d) => d.amount > 0 || d.deduction > 0);
      if (deposits.length === 0) throw new Error(t("factory-payroll.noAmountsEntered"));
      return postBulkPayroll({
        deposits,
        date: run.payDate,
        notes: run.notes || null,
        effectiveDate: run.effectiveDate || null,
      });
    },
    invalidate: [[API.factory.employees.path], ["/api/factory/employee-advances"]],
    success: {
      title: t("factory-payroll.payrollRunComplete"),
      description: t("factory-payroll.totalPaid2", { totalNet: String(formatFixed(totalNet)) }),
    },
    onSaved: () => {
      setPayrollOpen(false);
      payrollForm.setValue("amounts", {});
      payrollForm.setValue("deductions", {});
      payrollForm.setValue("notes", "");
      payrollForm.setValue("effectiveDate", "");
    },
    errorTitle: t("factory-payroll.runFailed"),
  });

  const grouped = useMemo(() => groupEmployeesByDepartment(employees), [employees]);

  const totalMonthlyBase = useMemo(
    () => employees.reduce((s, e) => s + parseFloat(e.monthlySalary || "0"), 0),
    [employees]
  );
  const payrollSource = { refetch, isError, employeesData, listComplete };
  return {
    ...payrollSource,
    employees,
    expandedGroup,
    grouped,
    isLoading,
    loadPreview,
    openPayroll,
    payrollForm,
    payrollMutation,
    payrollOpen,
    previewLoading,
    previewRows,
    recordChanges,
    setExpandedGroup,
    setPayrollOpen,
    totalMonthlyBase,
    totalNet,
  };
}

function indexPayrollPreview(preview: PayrollPreview[]) {
  const initialAmounts: Record<number, string> = {};
  const initialDeductions: Record<number, string> = {};
  const rows: Record<number, PayrollPreview> = {};
  for (const p of preview) {
    rows[p.employeeId] = p;
    const pay = parseFloat(p.calculatedPay);
    const ded = parseFloat(p.deduction);
    initialAmounts[p.employeeId] = pay > 0 ? pay.toFixed(2) : "";
    initialDeductions[p.employeeId] = ded > 0 ? ded.toFixed(2) : "";
  }
  return { rows, initialAmounts, initialDeductions };
}

function usePayrollEmployeeDirectory(selectedCompany: ReturnType<typeof useCompany>["selectedCompany"]) {
  const {
    data: directory,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: companyQueryKey(
      API.factory.employees.path,
      selectedCompany?.id,
      "payroll-directory",
      selectedCompany?.role
    ),
    placeholderData: () => undefined,
    enabled: Boolean(selectedCompany?.id),
    queryFn: ({ signal }) =>
      readEmployeeDirectory<Employee>(
        API.factory.employees.path,
        (url) => fetch(url, { credentials: "include", signal }),
        signal
      ),
  });
  const employeesData = useMemo(() => directory?.rows.filter((e) => e.active), [directory]);
  const listComplete = directory?.complete === true && !isError;
  const employees = useMemo(() => employeesData ?? [], [employeesData]);
  return { employeesData, employees, listComplete, isLoading, isError, refetch };
}

async function postBulkPayroll(payroll: {
  deposits: { employeeId: number; amount: number; deduction: number }[];
  date: string;
  notes: string | null;
  effectiveDate: string | null;
}) {
  const res = await fetch("/api/factory/employees/bulk-payroll", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(payroll),
  });
  if (!res.ok) {
    const e = await res.json();
    throw new Error(e.message);
  }
  return res.json();
}

function createQueryFn({
  startDate,
  endDate,
  t,
}: {
  startDate: string;
  endDate: string;
  t: typeof factoryPayrollText;
}) {
  return async () => {
    const res = await fetch(`/api/factory/employee-payroll-preview?startDate=${startDate}&endDate=${endDate}`, {
      credentials: "include",
    });
    if (!res.ok) throw new Error(t("factory-payroll.failedToLoadPreview"));
    return res.json();
  };
}
