// Extracted from ./AgentStatementPanelView.tsx
import { ArrowRightLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/page-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { drCrClass } from "@/lib/formatNumber";
import { format } from "date-fns";
import { balanceSideLabel } from "./agentStatementMath";
import { voucherBadgeClass } from "./AgentStatementPanelTypes";
import type { Account } from "@/pages/agents/agentStatementMath";
import type { GroupedVoucher } from "@/pages/agents/agentStatementMath";

export function AgentStatementTransactionsTable({
  selectedAccount,
  openingBalance,
  formatAmount,
  openingSide,
  vouchersWithBalance,
  phone,
  periodDebit,
  periodCredit,
  closingSide,
  closingBalance,
}: {
  selectedAccount: Account;
  openingBalance: number;
  formatAmount: (value: number) => string;
  openingSide: "Dr" | "Cr";
  vouchersWithBalance: GroupedVoucher[];
  phone: boolean;
  periodDebit: number;
  periodCredit: number;
  closingSide: "Dr" | "Cr";
  closingBalance: number;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-blue-400/25 dark:bg-[#0a1a33] print:rounded-none print:border-0 print:shadow-none">
      <Table mobileLayout="cards">
        <TableHeader>
          <TableRow className="border-b border-slate-200 bg-slate-100/90 hover:bg-slate-100/90 dark:border-blue-400/20 dark:bg-[#142b4d] dark:hover:bg-[#142b4d]">
            <TableHead className="h-11 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 w-[120px]">
              Date
            </TableHead>
            <TableHead className="h-11 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 w-[110px]">
              Type
            </TableHead>
            <TableHead className="h-11 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Particulars
            </TableHead>
            <TableHead className="h-11 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 text-right w-[130px]">
              Debit
            </TableHead>
            <TableHead className="h-11 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 text-right w-[130px]">
              Credit
            </TableHead>
            <TableHead className="h-11 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 text-right w-[145px]">
              Balance
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {/* Opening Balance row */}
          <TableRow
            className="bg-slate-50/90 hover:bg-slate-50/90 dark:bg-[#10243e] dark:hover:bg-[#10243e]"
            data-testid="row-opening-balance"
          >
            <TableCell className="py-3 text-xs font-bold text-muted-foreground uppercase tracking-wider" colSpan={3}>
              Opening Balance
            </TableCell>
            <TableCell className="py-3 text-right font-mono text-sm text-foreground">
              {selectedAccount.type === "supplier"
                ? openingBalance < 0
                  ? formatAmount(Math.abs(openingBalance))
                  : "—"
                : openingBalance > 0
                  ? formatAmount(openingBalance)
                  : "—"}
            </TableCell>
            <TableCell className="py-3 text-right font-mono text-sm text-foreground">
              {selectedAccount.type === "supplier"
                ? openingBalance > 0
                  ? formatAmount(openingBalance)
                  : "—"
                : openingBalance < 0
                  ? formatAmount(Math.abs(openingBalance))
                  : "—"}
            </TableCell>
            <TableCell className="py-3 text-right font-mono text-sm font-semibold">
              {formatAmount(Math.abs(openingBalance))}{" "}
              <span className="text-xs font-normal text-muted-foreground">{openingSide}</span>
            </TableCell>
          </TableRow>

          {vouchersWithBalance.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6}>
                <EmptyState icon={ArrowRightLeft} title="No transactions" description="No activity in this period" />
              </TableCell>
            </TableRow>
          ) : (
            vouchersWithBalance.map((v, idx) => {
              const bal = v.runningBalance ?? 0;
              const dateKey = v.voucherDate.split("T")[0];
              const dateFmt = format(new Date(dateKey + "T00:00:00"), "dd MMM yyyy");
              const note = v.narration?.trim() || v.voucherDescription?.trim() || "";
              return (
                <TableRow
                  key={v.voucherId}
                  className={`border-slate-100 transition-colors hover:bg-blue-50/70 dark:border-blue-400/10 dark:hover:bg-blue-500/10 ${idx % 2 === 1 ? "bg-slate-50/60 dark:bg-[#0e203b]" : ""}`}
                  data-testid={`row-voucher-${v.voucherId}`}
                >
                  <TableCell className="py-3 font-mono text-sm whitespace-nowrap text-muted-foreground">
                    {dateFmt}
                  </TableCell>
                  <TableCell className="py-3">
                    <Badge
                      variant="secondary"
                      className={`text-xs no-default-active-elevate font-semibold ${voucherBadgeClass(v.voucherType)}`}
                    >
                      {v.voucherType}
                    </Badge>
                  </TableCell>
                  <TableCell className="py-3">
                    {note && (
                      <p className={`text-xs text-muted-foreground ${phone ? "wrap-break-word" : "truncate max-w-xs"}`}>
                        {note}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="py-3 text-right font-mono text-sm">
                    {v.totalDebit > 0 ? (
                      <span className="text-foreground font-medium">{formatAmount(v.totalDebit)}</span>
                    ) : (
                      <span className="text-muted-foreground/40">—</span>
                    )}
                  </TableCell>
                  <TableCell className="py-3 text-right font-mono text-sm">
                    {v.totalCredit > 0 ? (
                      <span className="text-foreground font-medium">{formatAmount(v.totalCredit)}</span>
                    ) : (
                      <span className="text-muted-foreground/40">—</span>
                    )}
                  </TableCell>
                  <TableCell className="py-3 text-right font-mono text-sm font-semibold">
                    {formatAmount(Math.abs(bal))}{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      {balanceSideLabel(bal, selectedAccount.type)}
                    </span>
                  </TableCell>
                </TableRow>
              );
            })
          )}

          {/* Closing Balance row */}
          {vouchersWithBalance.length > 0 && (
            <TableRow
              className="border-t-2 border-blue-200 bg-blue-50/75 hover:bg-blue-50/75 dark:border-blue-400/40 dark:bg-[#142b4d] dark:hover:bg-[#142b4d]"
              data-testid="row-closing-balance"
            >
              <TableCell colSpan={3} className="py-3 text-xs font-bold text-muted-foreground uppercase tracking-wider">
                Closing Balance
              </TableCell>
              <TableCell className="py-3 text-right font-mono text-sm font-semibold text-foreground">
                {formatAmount(periodDebit)}
              </TableCell>
              <TableCell className="py-3 text-right font-mono text-sm font-semibold text-foreground">
                {formatAmount(periodCredit)}
              </TableCell>
              <TableCell className={`py-3 text-right font-mono text-sm font-bold ${drCrClass(closingSide)}`}>
                {formatAmount(Math.abs(closingBalance))}{" "}
                <span className={`text-xs font-normal ${drCrClass(closingSide)}`}>{closingSide}</span>
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
