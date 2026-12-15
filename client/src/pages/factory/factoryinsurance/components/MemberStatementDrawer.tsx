import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
/**
 * MemberStatementDrawer — extracted sub-component.
 *
 * Extracted from FactoryInsurance.tsx during the Phase 4 god-file split.
 */
import { useMemo } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { getQueryFn } from "@/lib/queryClient";
import { DirectoryChunks } from "@/components/DirectoryChunks";
import { useQuery } from "@tanstack/react-query";
import { Shield, FileText } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Table, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useDateFormat } from "@/contexts/DateFormatContext";
import type { InsuranceMember, LedgerEntry } from "../types";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";

const day = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);
const entryColumns = defineLoadedTableColumns(
  ["date", "voucher"] as const,
  { date: "Date", voucher: "Voucher" },
  { date: "date", voucher: "text" },
  { date: (r: LedgerEntry) => day(r.voucherDate), voucher: (r: LedgerEntry) => r.voucherNumber }
);

function useMemberEntries(memberId: number) {
  const { selectedCompany } = useCompany();

  return useQuery<LedgerEntry[]>({
    queryKey: ["/api/insurance/members", selectedCompany?.id, memberId, "entries", selectedCompany?.role],
    placeholderData: () => undefined,
    enabled: !!selectedCompany,
    queryFn: (context) =>
      getQueryFn<LedgerEntry[]>({ on401: "throw" })({
        ...context,
        queryKey: [`/api/insurance/members/${memberId}/entries`],
      }),
  });
}

export function MemberStatementDrawer({ member, onClose }: { member: InsuranceMember; onClose: () => void }) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  const { formatDisplayDate } = useDateFormat();
  const { data: entries = [], isLoading, isError, refetch } = useMemberEntries(member.id);
  const { selectedCompany } = useCompany();
  const rules = useToolbarColumnRules(
    isLoading || isError ? [] : entries,
    entryColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, member.id, isLoading, isError]),
    "insurance-statement",
    "Insurance statement filters"
  );
  const shown = isError ? entries : rules.filteredRows;
  const { totalDebit, totalCredit } = useMemo(() => {
    let totalDebit = 0;
    let totalCredit = 0;
    for (const entry of entries) {
      totalDebit += parseFloat(entry.debitAmount || "0");
      totalCredit += parseFloat(entry.creditAmount || "0");
    }
    return { totalCredit, totalDebit };
  }, [entries]);

  return (
    <Sheet open onOpenChange={(v) => !v && onClose()}>
      <SheetContent side="right" className="w-full sm:max-w-2xl flex flex-col gap-0 p-0">
        <SheetHeader className="px-6 pt-6 pb-4 border-b">
          <SheetTitle className="flex items-center gap-2">
            <Shield className="h-4 w-4" />
            {member.name} — Insurance Statement
          </SheetTitle>
          <p className="text-sm text-muted-foreground">
            {member.nationality && <span>{member.nationality} · </span>}
            {member.positionWorking && <span>{member.positionWorking} · </span>}
            <span>Started {formatDisplayDate(member.startDate)}</span>
          </p>
          <InsuranceStatementExportMenu member={member} entries={entries} />
        </SheetHeader>

        <div className="flex-1 overflow-auto p-6">
          {isLoading ? (
            <LoadingState className="py-12" />
          ) : isError && entries.length === 0 ? (
            <ErrorState onAction={() => void refetch()} actionLabel="Try again" className="py-12" />
          ) : entries.length === 0 ? (
            <EmptyState icon={FileText} title="No entries posted yet for this member." className="py-12" />
          ) : (
            <div className="space-y-4">
              <InsuranceStatementTotals {...{ totalCredit, totalDebit }} />

              {rules.controls}
              {rules.noMatches && (
                <p className="text-sm text-muted-foreground">No statement entries match the column filters.</p>
              )}
              <Table mobileLayout="cards">
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Voucher</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead className="text-end">Credit</TableHead>
                    <TableHead className="text-end">Debit</TableHead>
                  </TableRow>
                </TableHeader>
                <DirectoryChunks
                  table
                  columns={5}
                  count={shown.length}
                  render={(start, end) =>
                    shown.slice(start, end).map((e) => (
                      <TableRow key={e.id} data-testid={`row-entry-${e.id}`}>
                        <TableCell className="whitespace-nowrap">{formatDisplayDate(e.voucherDate)}</TableCell>
                        <TableCell className="font-mono text-xs">{e.voucherNumber}</TableCell>
                        <TableCell className="text-muted-foreground text-sm max-w-xs truncate">
                          {e.narration || e.description || "—"}
                        </TableCell>
                        <TableCell className="text-end font-mono">
                          {parseFloat(e.creditAmount || "0") > 0
                            ? formatDisplayUsd(parseFloat(e.creditAmount || "0"), 2)
                            : "—"}
                        </TableCell>
                        <TableCell className="text-end font-mono">
                          {parseFloat(e.debitAmount || "0") > 0
                            ? formatDisplayUsd(parseFloat(e.debitAmount || "0"), 2)
                            : "—"}
                        </TableCell>
                      </TableRow>
                    ))
                  }
                />
              </Table>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

function InsuranceStatementTotals({ totalCredit, totalDebit }: { totalCredit: number; totalDebit: number }) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  return (
    <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere gap-3">
      <Card>
        <CardContent className="pt-3 pb-3">
          <p className="text-xs text-muted-foreground">Total Credited</p>
          <p className="text-lg font-bold">{formatDisplayUsd(totalCredit, 2)}</p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-3 pb-3">
          <p className="text-xs text-muted-foreground">Total Debited</p>
          <p className="text-lg font-bold">{formatDisplayUsd(totalDebit, 2)}</p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-3 pb-3">
          <p className="text-xs text-muted-foreground">Net Balance</p>
          <p className="text-lg font-bold">{formatDisplayUsd(totalCredit - totalDebit, 2)}</p>
        </CardContent>
      </Card>
    </div>
  );
}

function InsuranceStatementExportMenu({ member, entries }: { member: InsuranceMember; entries: LedgerEntry[] }) {
  const { formatDisplayDate } = useDateFormat();
  return (
    <RowsExportMenu
      title="Insurance Statement"
      filters={[{ label: "Member", value: member.name }]}
      rows={entries}
      columns={[
        { header: "Date", value: (e) => formatDisplayDate(e.voucherDate) },
        { header: "Voucher", value: (e) => e.voucherNumber },
        { header: "Description", value: (e) => e.narration || e.description },
        {
          header: "Credit (USD)",
          value: (e) => (parseFloat(e.creditAmount || "0") > 0 ? parseFloat(e.creditAmount || "0") : null),
          type: "number",
        },
        {
          header: "Debit (USD)",
          value: (e) => (parseFloat(e.debitAmount || "0") > 0 ? parseFloat(e.debitAmount || "0") : null),
          type: "number",
        },
      ]}
      resource="factory.accounting"
      className="self-start"
      data-testid="button-export-insurance-statement"
    />
  );
}
