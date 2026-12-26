// Extracted from ./FactoryEmployeeWithdrawalsTab.tsx
import { formatFixed } from "@/lib/format";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useToast } from "@/hooks/use-toast";
import { today, type Employee, type CashAccount } from "./FactoryEmployeeWithdrawalsTabHelpers";
import { API } from "@/lib/api/endpoints";
import { readEmployeeDirectory } from "../employees/readEmployeeDirectory";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";
import { saveErrorToast } from "@/lib/saveErrorToast";

/** POSTs a withdrawal request; a non-2xx response throws the server message. */
async function postWithdrawal(url: string, body: Record<string, unknown>) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const e = await res.json();
    throw new Error(e.message);
  }
  return res.json();
}

export function useFactoryEmployeeWithdrawalsTabState() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const recordChanges = useExistingRecordChangeAccess();
  const [singleOpen, setSingleOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);

  const [singleForm, setSingleForm] = useState({
    employeeId: "",
    amount: "",
    date: today(),
    cashAccountId: "",
    notes: "",
  });

  const [bulkForm, setBulkForm] = useState({
    date: today(),
    cashAccountId: "",
    notes: "",
  });
  const [bulkAmounts, setBulkAmounts] = useState<Record<number, string>>({});

  const {
    data: directory,
    isError,
    refetch,
  } = useQuery({
    queryKey: companyQueryKey(
      API.factory.employees.path,
      selectedCompany?.id,
      "withdrawal-directory",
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
  const employeesData = directory?.rows;
  const listComplete = directory?.complete === true && !isError;
  const employees = employeesData ?? [];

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

  const singleMutation = useMutation({
    mutationFn: createSingleRequest({ recordChanges }),
    onSuccess: () => {
      toast({ title: t("factory-payroll.withdrawalRecorded") });
      setSingleOpen(false);
      setSingleForm({ employeeId: "", amount: "", date: today(), cashAccountId: "", notes: "" });
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey(API.factory.employees.path, selectedCompany?.id),
      });
    },
    onError: saveErrorToast(toast, { title: t("factory-payroll.saveFailed") }),
  });

  const bulkMutation = useMutation({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const withdrawals = employees
        .filter((e) => bulkAmounts[e.id] && parseFloat(bulkAmounts[e.id]) > 0)
        .map((e) => ({ employeeId: e.id, amount: bulkAmounts[e.id] }));
      if (withdrawals.length === 0) throw new Error(t("factory-payroll.enterAtLeastOne"));
      return postWithdrawal("/api/factory/employees/bulk-withdraw", {
        withdrawals,
        date: bulkForm.date,
        cashAccountId: bulkForm.cashAccountId,
        notes: bulkForm.notes || undefined,
      });
    },
    onSuccess: (data) => {
      toast({
        title: t("factory-payroll.bulkWithdrawalRecorded"),
        description: t("factory-payroll.employeesTotal", {
          count: String(data.results?.length ?? 0),
          totalAmount: String(formatFixed(data.totalAmount)),
        }),
      });
      setBulkOpen(false);
      setBulkAmounts({});
      setBulkForm({ date: today(), cashAccountId: "", notes: "" });
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey(API.factory.employees.path, selectedCompany?.id),
      });
    },
    onError: saveErrorToast(toast, { title: t("factory-payroll.saveFailed") }),
  });

  const bulkTotal = useMemo(
    () => Object.values(bulkAmounts).reduce((s, v) => s + (parseFloat(v) || 0), 0),
    [bulkAmounts]
  );

  return {
    wrapAdminAction,
    AdminDialog,
    recordChanges,
    setSingleOpen,
    singleOpen,
    setBulkOpen,
    bulkOpen,
    setSingleForm,
    singleForm,
    bulkForm,
    setBulkForm,
    bulkAmounts,
    setBulkAmounts,
    isError,
    employeesData,
    listComplete,
    refetch,
    employees,
    cashAccounts,
    singleMutation,
    bulkMutation,
    bulkTotal,
  };
}

type WithdrawalForm = { employeeId: string; amount: string; date: string; cashAccountId: string; notes: string };

function createSingleRequest({ recordChanges }: { recordChanges: ReturnType<typeof useExistingRecordChangeAccess> }) {
  return async (values: WithdrawalForm) => {
    if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
    return postWithdrawal(`/api/factory/employees/${values.employeeId}/withdraw`, {
      amount: values.amount,
      date: values.date,
      cashAccountId: values.cashAccountId,
      notes: values.notes || undefined,
    });
  };
}
