import { Table, TableHeader, TableHead, TableBody, TableRow, TableCell } from "@/components/ui/table";
// Extracted from ./GroupConsolidationAccounting.tsx to keep that module under the source-size cap.
import { useEffect, useMemo, useState } from "react";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { useQuery } from "@tanstack/react-query";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  label,
  read,
  type CompanyList,
  type Consolidation,
  type TransferReport,
} from "./GroupConsolidationAccountingTypes";

export function useGroupConsolidationAccountingState() {
  const [chosen, setChosen] = useState<number[]>([]);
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
  const companies = useQuery<CompanyList>({
    queryKey: ["/api/accounting/consolidation/companies"],
    queryFn: () => read("/api/accounting/consolidation/companies"),
    retry: false,
  });
  const available = companies.data?.companies ?? [];
  // Identity of the accessible selection is defined by company IDs, not by the
  // array object, so the default selection keys on the joined ID list.
  const availableIdsKey = available.map((x) => x.id).join(",");
  const companyScope = companies.data?.scope;
  useEffect(() => {
    if (!availableIdsKey) return;
    const ids = availableIdsKey.split(",").map(Number);
    setChosen((current) => (current.length === 0 ? ids : current));
  }, [companyScope, availableIdsKey]);
  const companyString = useMemo(
    () =>
      chosen
        .slice()
        .sort((a, b) => a - b)
        .join(","),
    [chosen]
  );
  const query = new URLSearchParams({ companyIds: companyString });
  if (from) query.set("fromDate", from);
  if (asOf) query.set("asOfDate", asOf);
  const ready = chosen.length > 0 && companies.isSuccess;
  const report = useQuery<Consolidation>({
    queryKey: ["/api/accounting/consolidation/report", companyString, from, asOf],
    queryFn: () => read("/api/accounting/consolidation/report?" + query.toString()),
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
  const companyName = (id: number) => available.find((c) => c.id === id)?.name ?? "Company #" + id;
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

export function GroupConsolidationAccountingCardSection({
  companyName,
  onlyIssues,
  setOnlyIssues,
  transfers,
}: Pick<
  ReturnType<typeof useGroupConsolidationAccountingState>,
  "companyName" | "onlyIssues" | "setOnlyIssues" | "transfers"
>) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Cash and loan transfer legs</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {transfers.isLoading && <LoadingState title="Loading transfer evidence" />}
        {transfers.isError && (
          <ErrorState
            title="Could not load transfer evidence"
            description={transfers.error.message}
            actionLabel="Retry"
            onAction={() => void transfers.refetch()}
          />
        )}
        {!transfers.isError && transfers.data && (
          <>
            <p className="text-sm">
              Checked {transfers.data.summary.total} · Matched
              {" " + transfers.data.summary.matched} · Flagged {transfers.data.summary.flagged}
              {transfers.data.summary.truncated ? " · Latest 250 per company (truncated)" : ""}
            </p>
            <div className="max-h-[600px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
              <Table mobileLayout="cards" className="w-full text-sm">
                <TableHeader>
                  <TableRow className="border-b text-left">
                    <TableHead className="p-2">Transfer</TableHead>
                    <TableHead className="p-2">Companies</TableHead>
                    <TableHead className="p-2 text-right">Source USD</TableHead>
                    <TableHead className="p-2">From voucher</TableHead>
                    <TableHead className="p-2">To voucher</TableHead>
                    <TableHead className="p-2">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {transfers.data.rows
                    .filter((t) => !onlyIssues || t.status !== "matched")
                    .map((t) => (
                      <TableRow key={t.transferId} className="border-b align-top">
                        <TableCell className="p-2">
                          #{t.transferId} · {t.type}
                          <div className="text-xs">{t.transferDate}</div>
                        </TableCell>
                        <TableCell className="p-2">
                          {companyName(t.fromCompanyId)}
                          <div className="text-muted-foreground">→ {companyName(t.toCompanyId)}</div>
                        </TableCell>
                        <TableCell className="p-2 text-right tabular-nums">{t.amountSourceUsd}</TableCell>
                        <TableCell className="p-2">
                          {t.fromVoucherId ? <span>{t.fromVoucherNumber ?? "#" + t.fromVoucherId}</span> : "Missing"}
                          <div className="text-xs">Interco GL: {t.sourceSideUsd ?? "Missing"}</div>
                        </TableCell>
                        <TableCell className="p-2">
                          {t.toVoucherId ? <span>{t.toVoucherNumber ?? "#" + t.toVoucherId}</span> : "Missing"}
                          <div className="text-xs">Interco GL: {t.destinationSideUsd ?? "Missing"}</div>
                        </TableCell>
                        <TableCell className="p-2">
                          {label(t.status)}
                          <div className="text-xs text-muted-foreground">{t.explanation}</div>
                        </TableCell>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
            </div>
            {transfers.data.rows.filter((t) => !onlyIssues || t.status !== "matched").length === 0 && (
              <EmptyState title="No matching transfers" />
            )}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} />
              Show only flagged transfers
            </label>
            <p className="text-xs text-muted-foreground">
              Voucher IDs belong to their own company. Switch to that authorized company before opening its original
              voucher; this page never substitutes the active company's voucher.
            </p>
            <p className="text-xs text-muted-foreground">{transfers.data.policy}</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
