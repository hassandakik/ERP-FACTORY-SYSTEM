import { CodeLabel } from "@/components/CodeLabel";
import type { Transfer } from "@/pages/group-consolidation/GroupConsolidationAccountingTypes";
import type { DataTableColumn } from "@/components/ui/data-table";
import { DataTable } from "@/components/ui/data-table";

// Extracted from ./GroupConsolidationAccounting.tsx to keep that module under the source-size cap.
import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { useQuery } from "@tanstack/react-query";
import { useParallelPrefetch } from "@/hooks/useParallelPrefetch";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { read, type CompanyList, type Consolidation, type TransferReport } from "./GroupConsolidationAccountingTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  groupConsolidationCatalog,
  groupConsolidationText,
  GroupConsolidationMessage,
} from "@/i18n/catalog/group-consolidation";

const REPORT_URL = "/api/accounting/consolidation/report";

const scopeOf = (companyIds: number[]) => [...companyIds].sort((a, b) => a - b).join(",");

/** The accessible companies and the ones ticked. Until the user changes the ticks, that is all of them. */
function useCompanySelection() {
  const [ticked, setTicked] = useState<number[] | null>(null);
  const companies = useQuery<CompanyList>({
    queryKey: ["/api/accounting/consolidation/companies"],
    queryFn: () => read("/api/accounting/consolidation/companies"),
    retry: false,
  });
  const available = companies.data?.companies ?? [];
  const allIds = available.map((x) => x.id);
  const setChosen: Dispatch<SetStateAction<number[]>> = (next) =>
    setTicked((current) => {
      const ids = typeof next === "function" ? next(current ?? allIds) : next;
      return scopeOf(ids) === scopeOf(allIds) ? null : ids;
    });
  return { companies, available, chosen: ticked ?? allIds, untouched: ticked === null, setChosen };
}

export function useGroupConsolidationAccountingState() {
  const { companies, available, chosen, untouched, setChosen } = useCompanySelection();
  const [from, setFrom] = useState("");
  const [asOf, setAsOf] = useState("");
  const [filter, setFilter] = useState("");
  const [includeZero, setIncludeZero] = useState(false);
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [tab, setTab] = useHubQueryState({
    key: "tab",
    allowedValues: ["pairs", "trial", "transfers", "workpaper"] as const,
    defaultValue: "pairs",
  });
  const companyString = scopeOf(chosen);
  // The opening report covers every accessible company, which the server resolves itself,
  // so it is read together with the company list instead of after it.
  const reportScope = untouched ? "all" : companyString;
  const query = new URLSearchParams({ companyIds: reportScope });
  if (from) query.set("fromDate", from);
  if (asOf) query.set("asOfDate", asOf);
  const ready = chosen.length > 0 && companies.isSuccess;
  const reportQuery = {
    queryKey: [REPORT_URL, reportScope, from, asOf],
    queryFn: (): Promise<Consolidation> => read(REPORT_URL + "?" + query.toString()),
  };
  useParallelPrefetch([reportQuery], untouched && companies.isPending);
  const report = useQuery<Consolidation>({
    ...reportQuery,
    // Until the companies are known the page is not on any report, so it shows none.
    queryKey: ready ? reportQuery.queryKey : [REPORT_URL],
    enabled: ready,
    retry: false,
  });
  const transfers = useQuery<TransferReport>({
    queryKey: ["/api/accounting/consolidation/transfers", companyString, asOf],
    queryFn: () => {
      const p = new URLSearchParams({ companyIds: companyString });
      if (asOf) p.set("asOfDate", asOf);
      return read("/api/accounting/consolidation/transfers?" + p.toString());
    },
    enabled: ready && tab === "transfers",
    retry: false,
  });
  const companyName = (id: number) =>
    available.find((c) => c.id === id)?.name ?? groupConsolidationText("group-consolidation.companyId", { id });
  const financialRows = useMemo(
    () =>
      report.data?.rows.filter(
        (x) =>
          (includeZero || Math.abs(Number(x.bookedUsd)) + Math.abs(Number(x.eliminationUsd)) > 0.005) &&
          (!filter ||
            [x.companyName, x.name, x.code, x.accountKind, x.financialClass].some((s) =>
              String(s ?? "")
                .toLowerCase()
                .includes(filter.toLowerCase())
            ))
      ) ?? [],
    [report.data, includeZero, filter]
  );
  return {
    asOf,
    available,
    chosen,
    companies,
    companyName,
    filter,
    financialRows,
    from,
    includeZero,
    onlyIssues,
    ready,
    report,
    setAsOf,
    setChosen,
    setFilter,
    setFrom,
    setIncludeZero,
    setOnlyIssues,
    setTab,
    tab,
    transfers,
  };
}

const TRANSFER_COLUMN: DataTableColumn<Transfer> = {
  id: "transfer",
  get header() {
    return groupConsolidationText("group-consolidation.transfer");
  },
  headerClassName: "p-2",
  className: "p-2",
  cell: (t) => (
    <>
      #{t.transferId} · {t.type}
      <div className="text-xs">{t.transferDate}</div>
    </>
  ),
};

const SOURCE_USD_TO_STATUS_COLUMNS: DataTableColumn<Transfer>[] = [
  {
    id: "sourceUsd",
    get header() {
      return groupConsolidationText("group-consolidation.sourceUsd");
    },
    numeric: true,
    headerClassName: "p-2",
    className: "p-2",
    cell: (t) => t.amountSourceUsd,
  },
  {
    id: "fromVoucher",
    get header() {
      return groupConsolidationText("group-consolidation.fromVoucher");
    },
    headerClassName: "p-2",
    className: "p-2",
    cell: (t) => (
      <>
        {t.fromVoucherId ? (
          <span>{t.fromVoucherNumber ?? "#" + t.fromVoucherId}</span>
        ) : (
          <GroupConsolidationMessage k="group-consolidation.missing" />
        )}
        <div className="text-xs">
          <GroupConsolidationMessage
            k="group-consolidation.intercoGl"
            params={{ sourceSideUsd: t.sourceSideUsd ?? <GroupConsolidationMessage k="group-consolidation.missing" /> }}
          />
        </div>
      </>
    ),
  },
  {
    id: "toVoucher",
    get header() {
      return groupConsolidationText("group-consolidation.toVoucher");
    },
    headerClassName: "p-2",
    className: "p-2",
    cell: (t) => (
      <>
        {t.toVoucherId ? (
          <span>{t.toVoucherNumber ?? "#" + t.toVoucherId}</span>
        ) : (
          <GroupConsolidationMessage k="group-consolidation.missing" />
        )}
        <div className="text-xs">
          <GroupConsolidationMessage
            k="group-consolidation.intercoGl2"
            params={{
              destinationSideUsd: t.destinationSideUsd ?? <GroupConsolidationMessage k="group-consolidation.missing" />,
            }}
          />
        </div>
      </>
    ),
  },
  {
    id: "status",
    get header() {
      return groupConsolidationText("group-consolidation.status");
    },
    headerClassName: "p-2",
    className: "p-2",
    cell: (t) => (
      <>
        <CodeLabel code={t.status} />
        <div className="text-xs text-muted-foreground">{t.explanation}</div>
      </>
    ),
  },
];

export function GroupConsolidationAccountingCardSection({
  companyName,
  onlyIssues,
  setOnlyIssues,
  transfers,
}: Pick<
  ReturnType<typeof useGroupConsolidationAccountingState>,
  "companyName" | "onlyIssues" | "setOnlyIssues" | "transfers"
>) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(groupConsolidationCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{mt("group-consolidation.cashAndLoanTransfer")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {transfers.isLoading && <LoadingState title={mt("group-consolidation.loadingTransferEvidence")} />}
        {transfers.isError && (
          <ErrorState
            title={mt("group-consolidation.couldNotLoadTransfer")}
            description={transfers.error.message}
            actionLabel={mt("group-consolidation.retry")}
            onAction={() => void transfers.refetch()}
          />
        )}
        {!transfers.isError && transfers.data && (
          <>
            <p className="text-sm">
              {mtNode("group-consolidation.checkedMatchedFlagged", {
                total: transfers.data.summary.total,
                value: " " + transfers.data.summary.matched,
                flagged: transfers.data.summary.flagged,
                value2: transfers.data.summary.truncated ? ` ${mt("group-consolidation.latest250PerCompany")}` : "",
              })}
            </p>
            <div className="max-h-[600px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
              <DataTable
                columns={[
                  TRANSFER_COLUMN,
                  {
                    id: "companies",
                    header: mt("group-consolidation.companies"),
                    headerClassName: "p-2",
                    className: "p-2",
                    cell: (t) => (
                      <>
                        {companyName(t.fromCompanyId)}
                        <div className="text-muted-foreground">→ {companyName(t.toCompanyId)}</div>
                      </>
                    ),
                  },
                  ...SOURCE_USD_TO_STATUS_COLUMNS,
                ]}
                rows={transfers.data.rows.filter((t) => !onlyIssues || t.status !== "matched")}
                rowKey={(t) => t.transferId}
                rowProps={() => ({ className: "border-b align-top" })}
              />
            </div>
            {transfers.data.rows.filter((t) => !onlyIssues || t.status !== "matched").length === 0 && (
              <EmptyState title={mt("group-consolidation.noMatchingTransfers")} />
            )}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} />
              {mt("group-consolidation.showOnlyFlaggedTransfers")}
            </label>
            <p className="text-xs text-muted-foreground">{mt("group-consolidation.voucherIdsBelongTo")}</p>
            <p className="text-xs text-muted-foreground">{transfers.data.policy}</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
