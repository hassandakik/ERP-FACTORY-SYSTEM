// Extracted from ./TransporterStatement.tsx
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { fmtAmt, fmtNum, today } from "./transporterstatement/utils";
import { StatusBadge } from "./transporterstatement/components/StatusBadge";
import { DueDateCell } from "./transporterstatement/components/DueDateCell";
import type { useTransporterStatementModel } from "./TransporterStatementModel";

export function TransporterStatementSection1({ m }: { m: ReturnType<typeof useTransporterStatementModel> }) {
  return (
    <div className="flex-1 overflow-auto rounded-md border bg-card">
      {!m.selectedAccountId ? (
        <div className="flex flex-col items-center justify-center h-48 gap-2 text-muted-foreground print:hidden">
          <p className="text-sm">Select a transporter account to view the statement</p>
        </div>
      ) : m.loadingStatement ? (
        <div className="p-4 space-y-2 print:hidden">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      ) : m.statementError ? (
        <div className="flex flex-col items-center justify-center h-48 gap-2 text-destructive print:hidden">
          <p className="text-sm font-medium">Failed to load statement</p>
          <p className="text-xs text-muted-foreground">{m.statementErrorObj?.message ?? "Unknown error"}</p>
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[90px]">Date</TableHead>
              <TableHead>Description</TableHead>
              <TableHead className="w-[110px]">Number Plate</TableHead>
              <TableHead className="w-[110px] text-right">Debit</TableHead>
              <TableHead className="w-[110px] text-right">Credit</TableHead>
              <TableHead className="w-[120px] text-right">Balance</TableHead>
              <TableHead className="w-[150px]">Date to be Paid</TableHead>
              <TableHead className="w-[110px]">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {/* Opening balance row */}
            {m.statement && (
              <TableRow className="bg-muted/30 text-xs text-muted-foreground italic">
                <TableCell></TableCell>
                <TableCell>Opening Balance</TableCell>
                <TableCell></TableCell>
                <TableCell></TableCell>
                <TableCell></TableCell>
                <TableCell className="text-right tabular-nums font-medium text-foreground not-italic">
                  {fmtNum(m.statement.openingBalance)}
                </TableCell>
                <TableCell></TableCell>
                <TableCell></TableCell>
              </TableRow>
            )}

            {(m.statement?.rows?.length ?? 0) === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted-foreground py-10 text-sm">
                  No entries for the selected period
                </TableCell>
              </TableRow>
            ) : (
              m.statement?.rows?.map((row) => {
                const bal = parseFloat(row.runningBalance);
                const isOverdue = row.dateToBePaid && row.dateToBePaid < today() && row.status && row.status !== "paid";
                const isPaid = row.status === "paid";
                return (
                  <TableRow
                    key={row.id}
                    className={cn(isOverdue ? "bg-destructive/5" : "", isPaid ? "opacity-50" : "")}
                    data-testid={`row-statement-${row.id}`}
                  >
                    <TableCell className="text-sm tabular-nums whitespace-nowrap">{m.formatDate(row.date)}</TableCell>
                    <TableCell className="text-sm max-w-[260px]">
                      <div className="truncate" title={row.description}>
                        {row.description || row.narration || row.voucherNumber}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">
                      {row.numberPlate ? (
                        <Badge variant="outline" className="font-mono text-xs">
                          {row.numberPlate}
                        </Badge>
                      ) : row.containerNumber ? (
                        <span className="text-xs text-muted-foreground">{row.containerNumber}</span>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-sm text-destructive">
                      {fmtAmt(row.debit)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-sm text-green-700 dark:text-green-400">
                      {fmtAmt(row.credit)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right tabular-nums text-sm font-medium",
                        bal > 0
                          ? "text-amber-700 dark:text-amber-400"
                          : bal < 0
                            ? "text-green-700 dark:text-green-400"
                            : "text-muted-foreground"
                      )}
                    >
                      {fmtNum(row.runningBalance)}
                    </TableCell>
                    <TableCell>
                      {m.isViewer ? (
                        <span className="text-sm">{row.dateToBePaid ? m.formatDate(row.dateToBePaid) : "—"}</span>
                      ) : (
                        <DueDateCell row={row} onSave={m.handleDueDateSave} />
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={row.status} paidAmount={row.paidAmount} total={row.credit} />
                    </TableCell>
                  </TableRow>
                );
              })
            )}

            {/* Closing balance row */}
            {m.statement?.rows && m.statement.rows.length > 0 && (
              <TableRow className="bg-muted/30 font-semibold text-xs summary-row">
                <TableCell></TableCell>
                <TableCell className="text-muted-foreground italic">Closing Balance</TableCell>
                <TableCell></TableCell>
                <TableCell className="text-right tabular-nums text-destructive">
                  {fmtNum(String(m.stats?.totalDebit ?? 0))}
                </TableCell>
                <TableCell className="text-right tabular-nums text-green-700 dark:text-green-400">
                  {fmtNum(String(m.stats?.totalCredit ?? 0))}
                </TableCell>
                <TableCell
                  className={cn(
                    "text-right tabular-nums",
                    m.closingBal > 0
                      ? "text-amber-700 dark:text-amber-400"
                      : m.closingBal < 0
                        ? "text-green-700 dark:text-green-400"
                        : ""
                  )}
                >
                  {fmtNum(m.statement.closingBalance)}
                  {m.closingBal !== 0 && (
                    <span className="ml-1 font-normal text-xs text-muted-foreground">
                      {m.closingBal > 0 ? "Cr" : "Dr"}
                    </span>
                  )}
                </TableCell>
                <TableCell></TableCell>
                <TableCell></TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
