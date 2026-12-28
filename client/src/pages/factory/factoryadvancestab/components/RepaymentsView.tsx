import type { DataTableColumn } from "@/components/ui/data-table";
import { ViewUsd } from "@/components/ViewUsd";
/**
 * RepaymentsView — extracted sub-component.
 *
 * Extracted from FactoryAdvancesTab.tsx during the Phase 4 god-file split.
 */
import { useState, useMemo } from "react";
import { ErrorState } from "@/components/ui/page-state";
import { useQuery } from "@tanstack/react-query";
import { useFormatters } from "@/lib/format/useFormatters";
import { Banknote, RotateCcw } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable } from "@/components/ui/data-table";

import { Skeleton } from "@/components/ui/skeleton";
import type { FactoryWorker } from "@shared/schema";

import type { RepaymentRecord } from "../types";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { API } from "@/lib/api/endpoints";
import { useCompany } from "@/contexts/CompanyContext";
import { fetchContinuousJson } from "@/lib/continuousListClient";
import { loadCompleteStructuredList } from "@/lib/completeStructuredList";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";

import { repaymentColumns } from "./repaymentColumns";
import { FilterNoMatchesMessage } from "@/pages/stock-ledger/columnFilterParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, factoryPayrollText, FactoryPayrollMessage } from "@/i18n/catalog/factory-payroll";
import { sumRows } from "@/lib/sumRows";

const dateColumns = (
  formatDate: ReturnType<typeof useFormatters>["formatDateOrDash"]
): DataTableColumn<RepaymentRecord>[] => [
  {
    id: "loanDate",
    header: <FactoryPayrollMessage k="factory-payroll.loanDate" />,
    cellProps: (r) => ({ "data-testid": `text-repayment-loan-date-${r.id}` }),
    cell: (r) => formatDate(r.advanceDate),
  },
  {
    id: "repaymentDate",
    header: <FactoryPayrollMessage k="factory-payroll.repaymentDate" />,
    cellProps: (r) => ({ "data-testid": `text-repayment-date-${r.id}` }),
    cell: (r) => formatDate(r.repaymentDate),
  },
];

const ACTIVE_WORKERS = `${API.factory.workers.path}?active=true`;
const NO_REPAYMENTS: RepaymentRecord[] = [];

/** Every repayment of the worker selection, read page by page (the legacy array is cut at a ceiling). */
function readAllRepayments(filterWorker: string, signal?: AbortSignal) {
  return loadCompleteStructuredList<RepaymentRecord>(
    (page, limit) => {
      const params = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (filterWorker !== "all") params.set("workerId", filterWorker);
      return fetchContinuousJson(`${API.factory.advanceRepayments.path}?${params}`, {
        signal,
        fallbackError: factoryPayrollText("factory-payroll.failedToLoadRepayments"),
      });
    },
    { signal }
  );
}

/** All rows, the rows column rules may use (only a complete chain), and whether the chain is incomplete. */
function repaymentRows(result: { rows: RepaymentRecord[]; complete: boolean } | undefined) {
  if (!result) return { list: NO_REPAYMENTS, filterable: NO_REPAYMENTS, incomplete: false };
  return { list: result.rows, filterable: result.complete ? result.rows : NO_REPAYMENTS, incomplete: !result.complete };
}

function RepaymentsSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[1, 2].map((i) => (
          <Skeleton key={i} className="h-24 rounded-md" />
        ))}
      </div>
      <Skeleton className="h-64 rounded-md" />
    </div>
  );
}

function RepaymentStats({ totalRepaid, count }: { totalRepaid: number; count: number }) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <Card>
        <CardContent className="p-4 flex items-center gap-3">
          <div className="p-2 rounded-md bg-success-soft">
            <RotateCcw className="h-5 w-5 text-success-soft-foreground" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t("factory-payroll.totalRepaid")}</p>
            <p className="text-lg font-bold" data-testid="text-repayments-total">
              <ViewUsd value={totalRepaid} />
            </p>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="p-4 flex items-center gap-3">
          <div className="p-2 rounded-md bg-blue-100 dark:bg-blue-900/30">
            <Banknote className="h-5 w-5 text-blue-600 dark:text-blue-400" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t("factory-payroll.totalRepayments")}</p>
            <p className="text-lg font-bold" data-testid="text-repayments-count">
              {count}
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

const WORKER_COLUMN: DataTableColumn<RepaymentRecord> = {
  id: "worker",
  header: <FactoryPayrollMessage k="factory-payroll.worker" />,
  className: "font-medium",
  cellProps: (r) => ({ "data-testid": `text-repayment-worker-${r.id}` }),
  cell: (r) => r.workerName,
};

const AMOUNT_PAID_TO_NOTES_COLUMNS: DataTableColumn<RepaymentRecord>[] = [
  {
    id: "amountPaid",
    header: <FactoryPayrollMessage k="factory-payroll.amountPaid" />,
    numeric: true,
    className: "font-mono",
    cellProps: (r) => ({ "data-testid": `text-repayment-amount-${r.id}` }),
    cell: (r) => <ViewUsd value={r.amount} />,
    total: (rows) => <ViewUsd value={sumRows(rows, (r) => r.amount)} />,
  },
  {
    id: "cashAccount",
    header: <FactoryPayrollMessage k="factory-payroll.cashAccount" />,
    className: "text-sm text-muted-foreground",
    cellProps: (r) => ({ "data-testid": `text-repayment-account-${r.id}` }),
    cell: (r) => r.cashAccountName || "\u2014",
  },
  {
    id: "notes",
    header: <FactoryPayrollMessage k="factory-payroll.notes" />,
    className: "text-sm text-muted-foreground max-w-[200px] truncate",
    cell: (r) => r.notes || "\u2014",
  },
];

export function RepaymentsView() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const { formatDateOrDash: formatDate } = useFormatters();
  const { selectedCompany } = useCompany();
  const [filterWorker, setFilterWorker] = useState("all");

  const { data: workers } = useQuery<FactoryWorker[]>({
    queryKey: companyQueryKey(ACTIVE_WORKERS, selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch(ACTIVE_WORKERS, { credentials: "include" });
      return res.json();
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const {
    data: repayments,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["/api/factory/advance-repayments", filterWorker, selectedCompany?.id],
    queryFn: ({ signal }) => readAllRepayments(filterWorker, signal),
  });
  const { list, filterable, incomplete } = repaymentRows(repayments);
  const rules = useToolbarColumnRules(
    filterable,
    repaymentColumns,
    `advance-repayments:${selectedCompany?.id}:${filterWorker}`,
    "advance-repayments",
    t("factory-payroll.repaymentColumnFilters")
  );

  const stats = useMemo(() => {
    const totalRepaid = list.reduce((s, r) => s + parseFloat(r.amount || "0"), 0);
    return { totalRepaid, count: list.length };
  }, [list]);

  if (isLoading) return <RepaymentsSkeleton />;

  if (isError && !repayments) {
    return <ErrorState onAction={() => void refetch()} actionLabel={t("factory-payroll.tryAgain")} />;
  }

  return (
    <div className="space-y-4">
      <RepaymentStats totalRepaid={stats.totalRepaid} count={stats.count} />
      <div className="flex flex-wrap items-center gap-3">
        <Select value={filterWorker} onValueChange={setFilterWorker}>
          <SelectTrigger
            className="w-48"
            aria-label={t("factory-payroll.worker")}
            data-testid="select-repayments-filter-worker"
          >
            <SelectValue placeholder={t("factory-payroll.allWorkers")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("factory-payroll.allWorkers")}</SelectItem>
            {(workers || []).map((w) => (
              <SelectItem key={w.id} value={String(w.id)}>
                {w.fullName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <RowsExportMenu
          title={t("factory-payroll.advanceRepayments")}
          rows={list}
          columns={[
            { header: t("factory-payroll.worker"), value: (r) => r.workerName },
            { header: t("factory-payroll.loanDate"), value: (r) => (r.advanceDate ? formatDate(r.advanceDate) : null) },
            {
              header: t("factory-payroll.repaymentDate"),
              value: (r) => (r.repaymentDate ? formatDate(r.repaymentDate) : null),
            },
            { header: t("factory-payroll.amountPaidUsd"), value: (r) => parseFloat(r.amount || "0"), type: "number" },
            { header: t("factory-payroll.cashAccount"), value: (r) => r.cashAccountName },
            { header: t("factory-payroll.notes"), value: (r) => r.notes },
          ]}
          resource="factory.payroll"
          className="ms-auto"
          data-testid="button-export-repayments"
        />
      </div>

      {rules.controls}
      {incomplete && (
        <p className="text-xs text-muted-foreground" data-testid="advance-repayments-incomplete">
          {t("factory-payroll.columnFiltersUnavailableUntil")}
        </p>
      )}
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <DataTable
              columns={[WORKER_COLUMN, ...dateColumns(formatDate), ...AMOUNT_PAID_TO_NOTES_COLUMNS]}
              rows={rules.filteredRows}
              totalRows={!incomplete ? undefined : null}
              rowKey={(r) => r.id}
              emptyMessage={
                rules.noMatches ? <FilterNoMatchesMessage /> : factoryPayrollText("factory-payroll.noRepaymentsFound")
              }
              rowProps={(r) => ({ "data-testid": `row-repayment-${r.id}` })}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
