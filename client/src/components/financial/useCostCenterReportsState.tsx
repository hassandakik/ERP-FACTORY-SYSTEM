import { errorToast } from "@/lib/errorToast";
// Extracted from ./CostCenterReports.tsx to keep that module under the source-size cap.
import { formatFixed } from "@/lib/format";
import { DataTable } from "@/components/ui/data-table";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { useAppMode } from "@/contexts/AppModeContext";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { type CostCenter, readCostCenterApi, writeCostCenterApi } from "@/api/costCentersApi";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import {
  dateStart,
  type Summary,
  type Activity,
  type ExpenseAccount,
  type BudgetRow,
} from "./useCostCenterReportsStateHelpers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { financialCatalog, financialText as t, financialText } from "@/i18n/catalog/financial";
export { strictMoney } from "./useCostCenterReportsStateHelpers";

function dateEnd(): string {
  const now = new Date();
  return (
    now.getFullYear() +
    "-" +
    String(now.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()).padStart(2, "0")
  );
}

export const message = (e: unknown) => (e instanceof Error ? e.message : financialText("financial.requestFailed"));

export function useCostCenterReportsState({ baseUrl, centers }: { baseUrl: string; centers: CostCenter[] }) {
  const { selectedCompany } = useCompany();
  const factory = useAppMode() === "factory";
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const role = selectedCompany?.role || "";
  const companyId = selectedCompany?.id;
  const isEditor = ["Developer", "Owner", "Admin"].includes(role);
  const [from, setFrom] = useState(dateStart);
  const [to, setTo] = useState(dateEnd);
  const [centerFilter, setCenterFilter] = useState("all");
  const [accountFilter, setAccountFilter] = useState("all");
  const [treatment, setTreatment] = useState("ALL");
  const [consolidated, setConsolidated] = useState(false);
  const [view, setView] = useState<"centers" | "departments" | "accounts" | "months" | "activity">("centers");
  const [offset, setOffset] = useState(0);
  const [exporting, setExporting] = useState<string | null>(null);
  const [budgetCenter, setBudgetCenter] = useState("");
  const [budgetMonth, setBudgetMonth] = useState(() => dateStart().slice(0, 7));
  const [budgetAmount, setBudgetAmount] = useState("0");
  const [budgetNotes, setBudgetNotes] = useState("");
  const [budgetReason, setBudgetReason] = useState("Monthly cost center budget");
  const params = useMemo(() => {
    const p = new URLSearchParams({ fromDate: from, toDate: to, treatment });
    if (centerFilter !== "all") p.set("costCenterId", centerFilter);
    if (accountFilter !== "all") p.set("accountId", accountFilter);
    return p.toString();
  }, [from, to, treatment, centerFilter, accountFilter]);
  const summaryUrl = baseUrl + (consolidated ? "/reports/consolidated" : "/reports/summary") + "?" + params;
  const activityUrl =
    baseUrl +
    (consolidated ? "/reports/consolidated/activity" : "/reports/activity") +
    "?" +
    params +
    "&limit=50&offset=" +
    offset;
  const queryActive = !!companyId && from.length === 10 && to.length === 10 && from <= to;
  const {
    data: summary,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<Summary>({
    queryKey: [baseUrl, companyId, "phase6", "summary", consolidated, params],
    queryFn: () => readCostCenterApi<Summary>(summaryUrl),
    enabled: queryActive,
    staleTime: 30000,
  });
  const {
    data: activity,
    isLoading: activityLoading,
    error: activityError,
  } = useQuery<{ activity: Activity[] }>({
    queryKey: [baseUrl, companyId, "phase6", "activity", consolidated, params, offset],
    queryFn: () => readCostCenterApi<{ activity: Activity[] }>(activityUrl),
    enabled: queryActive && view === "activity",
    staleTime: 30000,
  });
  const { data: accounts } = useQuery<{ accounts: ExpenseAccount[] }>({
    queryKey: [baseUrl, companyId, "automation", "accounts"],
    queryFn: () => readCostCenterApi<{ accounts: ExpenseAccount[] }>(baseUrl + "/automation/accounts"),
    enabled: !!companyId,
  });
  const { data: budgetList } = useQuery<{ budgets: BudgetRow[] }>({
    queryKey: [baseUrl, companyId, "phase6", "budgets", budgetMonth],
    queryFn: () =>
      readCostCenterApi<{ budgets: BudgetRow[] }>(
        baseUrl + "/budgets?fromDate=" + budgetMonth + "-01&toDate=" + budgetMonth + "-28"
      ),
    enabled: !!companyId && !!budgetMonth && !consolidated,
  });
  const chart = useMemo(
    () =>
      (summary?.months || []).map((m) => ({
        month: m.month,
        Expense: Number(m.expense),
        Unallocated: Number(m.unallocated),
        Budget: Number(m.budget),
        "Inventory (separate)": Number(m.inventoryCost),
      })),
    [summary]
  );
  const budgetEntry = budgetList?.budgets.find((b) => b.costCenterId === Number(budgetCenter));
  useEffect(() => {
    if (!budgetCenter || !budgetList) return;
    const existing = budgetList.budgets.find((b) => b.costCenterId === Number(budgetCenter));
    setBudgetAmount(existing?.amountUsd || "0");
    setBudgetNotes(existing?.notes || "");
  }, [budgetCenter, budgetMonth, budgetList]);

  const budgetSave = useMutation({
    mutationFn: () =>
      writeCostCenterApi("PUT", baseUrl + "/budgets/" + budgetCenter + "/" + budgetMonth, {
        amountUsd: budgetAmount.trim(),
        notes: budgetNotes.trim() || null,
        reason: budgetReason.trim(),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [baseUrl, companyId, "phase6"] });
      toast({ title: t("financial.budgetSaved"), description: t("financial.analyticalBudgetOnly") });
    },
    onError: (e) => toast(errorToast(t("financial.couldNotSaveBudget"), message(e))),
  });
  function changeFilter(set: (v: string) => void, v: string) {
    set(v);
    setOffset(0);
  }
  async function download(format: "xlsx" | "pdf" | "csv", detail = false) {
    setExporting(format);
    try {
      const base = baseUrl + (consolidated ? "/reports/consolidated/export" : "/reports/export");
      await downloadFromUrl(
        base +
          "?" +
          params +
          "&format=" +
          format +
          "&view=" +
          (detail ? "activity" : view === "centers" ? "summary" : view),
        { fileName: exportFileName("cost centers " + (detail ? "activity" : view), format, { from, to }) }
      );
    } catch (e) {
      toast(errorToast(t("financial.exportFailed"), message(e)));
    } finally {
      setExporting(null);
    }
  }
  function navigateTo(row: Activity) {
    if (row.voucherId) {
      navigate((factory ? "/factory/voucher-detail/" : "/voucher-detail/") + row.voucherId);
    } else if (factory && row.factoryDaybookEntryId) {
      navigate("/factory/daybook?entryId=" + row.factoryDaybookEntryId);
    }
  }
  return {
    accountFilter,
    accounts,
    activity,
    activityError,
    activityLoading,
    budgetAmount,
    budgetCenter,
    budgetEntry,
    budgetList,
    budgetMonth,
    budgetNotes,
    budgetReason,
    budgetSave,
    centerFilter,
    centers,
    changeFilter,
    chart,
    consolidated,
    download,
    error,
    exporting,
    from,
    isEditor,
    isError,
    isLoading,
    navigateTo,
    offset,
    queryActive,
    refetch,
    setAccountFilter,
    setBudgetAmount,
    setBudgetCenter,
    setBudgetMonth,
    setBudgetNotes,
    setBudgetReason,
    setCenterFilter,
    setConsolidated,
    setFrom,
    setOffset,
    setTo,
    setTreatment,
    setView,
    summary,
    to,
    treatment,
    view,
  };
}

export function CostCenterReportsSection({
  activity,
  activityError,
  activityLoading,
  navigateTo,
}: Pick<
  ReturnType<typeof useCostCenterReportsState>,
  "activity" | "activityError" | "activityLoading" | "navigateTo"
>) {
  const { tNode, t } = useModuleTranslation(financialCatalog);
  return (
    <DataTable
      minimumWidth="780px"
      loading={activityLoading}
      loadingMessage={t("financial.loadingSourceTransactions")}
      error={activityError}
      errorMessage={activityError ? message(activityError) : undefined}
      columns={[
        {
          id: "source",
          header: t("financial.dateSource"),
          cell: (x) => (
            <>
              <p>{x.sourceDate?.slice(0, 10)}</p>
              {x.voucherId || x.factoryDaybookEntryId ? (
                <button className="text-primary text-xs hover:underline text-start" onClick={() => navigateTo(x)}>
                  {x.voucherNumber ||
                    financialText("financial.daybookFactorydaybookentryid", {
                      factoryDaybookEntryId: x.factoryDaybookEntryId,
                    })}
                </button>
              ) : (
                <span className="text-xs">{tNode("financial.allocation", { id: x.id })}</span>
              )}
            </>
          ),
        },
        { id: "center", header: t("financial.costCenter"), cell: (x) => `${x.costCenterCode} — ${x.costCenterName}` },
        { id: "account", header: t("financial.account"), value: (x) => x.accountName },
        {
          id: "treatment",
          header: t("financial.treatment"),
          cell: (x) => (
            <>
              <span className="block">{x.treatment}</span>
              <span className="text-xs text-muted-foreground">{x.allocationOrigin}</span>
            </>
          ),
        },
        {
          id: "original",
          header: t("financial.originalAmount"),
          numeric: true,
          className: "font-mono",
          cell: (x) => `${x.currency} ${formatFixed(x.amountNative)}`,
        },
        { id: "usd", header: "USD", numeric: true, className: "font-mono", cell: (x) => formatFixed(x.amountUsd) },
      ]}
      rows={activity?.activity || []}
      rowKey={(x) => x.companyId + ":" + x.id}
    />
  );
}
