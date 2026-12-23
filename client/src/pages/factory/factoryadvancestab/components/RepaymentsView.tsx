import { ViewUsd } from "@/components/ViewUsd";
/**
 * RepaymentsView — extracted sub-component.
 *
 * Extracted from FactoryAdvancesTab.tsx during the Phase 4 god-file split.
 */
import { useState, useMemo } from "react";
import { ErrorState } from "@/components/ui/page-state";
import { useQuery } from "@tanstack/react-query";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { Banknote, RotateCcw } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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
import { NoMatches } from "@/pages/stock-ledger/columnFilterParts";
import { repaymentColumns } from "./repaymentColumns";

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
        fallbackError: "Failed to load repayments",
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
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <Card>
        <CardContent className="p-4 flex items-center gap-3">
          <div className="p-2 rounded-md bg-success-soft">
            <RotateCcw className="h-5 w-5 text-success-soft-foreground" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Total Repaid</p>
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
            <p className="text-xs text-muted-foreground">Total Repayments</p>
            <p className="text-lg font-bold" data-testid="text-repayments-count">
              {count}
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function RepaymentsView() {
  const { formatDisplayDate } = useDateFormat();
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
    "Repayment column filters"
  );

  const stats = useMemo(() => {
    const totalRepaid = list.reduce((s, r) => s + parseFloat(r.amount || "0"), 0);
    return { totalRepaid, count: list.length };
  }, [list]);

  const formatDate = (val: string | null | undefined) => {
    if (!val) return "\u2014";
    try {
      return formatDisplayDate(val);
    } catch {
      return "\u2014";
    }
  };

  if (isLoading) return <RepaymentsSkeleton />;

  if (isError && !repayments) {
    return <ErrorState onAction={() => void refetch()} actionLabel="Try again" />;
  }

  return (
    <div className="space-y-4">
      <RepaymentStats totalRepaid={stats.totalRepaid} count={stats.count} />
      <div className="flex flex-wrap items-center gap-3">
        <Select value={filterWorker} onValueChange={setFilterWorker}>
          <SelectTrigger className="w-48" aria-label="Worker" data-testid="select-repayments-filter-worker">
            <SelectValue placeholder="All Workers" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Workers</SelectItem>
            {(workers || []).map((w) => (
              <SelectItem key={w.id} value={String(w.id)}>
                {w.fullName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <RowsExportMenu
          title="Advance Repayments"
          rows={list}
          columns={[
            { header: "Worker", value: (r) => r.workerName },
            { header: "Loan Date", value: (r) => (r.advanceDate ? formatDate(r.advanceDate) : null) },
            { header: "Repayment Date", value: (r) => (r.repaymentDate ? formatDate(r.repaymentDate) : null) },
            { header: "Amount Paid (USD)", value: (r) => parseFloat(r.amount || "0"), type: "number" },
            { header: "Cash Account", value: (r) => r.cashAccountName },
            { header: "Notes", value: (r) => r.notes },
          ]}
          resource="factory.payroll"
          className="ms-auto"
          data-testid="button-export-repayments"
        />
      </div>

      {rules.controls}
      {incomplete && (
        <p className="text-xs text-muted-foreground" data-testid="advance-repayments-incomplete">
          Column filters unavailable until the complete report is loaded.
        </p>
      )}
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table mobileLayout="cards">
              <TableHeader className="sticky top-0 z-30 bg-background">
                <TableRow>
                  <TableHead>Worker</TableHead>
                  <TableHead>Loan Date</TableHead>
                  <TableHead>Repayment Date</TableHead>
                  <TableHead className="text-end">Amount Paid</TableHead>
                  <TableHead>Cash Account</TableHead>
                  <TableHead>Notes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rules.noMatches ? (
                  <NoMatches colSpan={6} />
                ) : list.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                      No repayments found
                    </TableCell>
                  </TableRow>
                ) : (
                  rules.filteredRows.map((r) => (
                    <TableRow key={r.id} data-testid={`row-repayment-${r.id}`}>
                      <TableCell className="font-medium" data-testid={`text-repayment-worker-${r.id}`}>
                        {r.workerName}
                      </TableCell>
                      <TableCell data-testid={`text-repayment-loan-date-${r.id}`}>
                        {formatDate(r.advanceDate)}
                      </TableCell>
                      <TableCell data-testid={`text-repayment-date-${r.id}`}>{formatDate(r.repaymentDate)}</TableCell>
                      <TableCell className="text-end font-mono" data-testid={`text-repayment-amount-${r.id}`}>
                        <ViewUsd value={r.amount} />
                      </TableCell>
                      <TableCell
                        className="text-sm text-muted-foreground"
                        data-testid={`text-repayment-account-${r.id}`}
                      >
                        {r.cashAccountName || "\u2014"}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground max-w-[200px] truncate">
                        {r.notes || "\u2014"}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
