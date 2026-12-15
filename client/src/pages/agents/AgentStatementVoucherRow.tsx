// Extracted from ./AgentStatementTransactionsTable.tsx so the statement table stays small.
import { Badge } from "@/components/ui/badge";
import { TableCell, TableRow } from "@/components/ui/table";
import { format } from "date-fns";
import { balanceSideLabel, type GroupedVoucher } from "./agentStatementMath";
import { voucherBadgeClass } from "./AgentStatementPanelTypes";

/** One voucher line. A row hidden by a column rule stays in the printed statement. */
export function AgentStatementVoucherRow({
  voucher: v,
  striped,
  shown,
  phone,
  accountType,
  formatAmount,
}: {
  voucher: GroupedVoucher;
  striped: boolean;
  shown: boolean;
  phone: boolean;
  accountType: string;
  formatAmount: (value: number) => string;
}) {
  const bal = v.runningBalance ?? 0;
  const dateKey = v.voucherDate.split("T")[0];
  const dateFmt = format(new Date(dateKey + "T00:00:00"), "dd MMM yyyy");
  const note = v.narration?.trim() || v.voucherDescription?.trim() || "";
  return (
    <TableRow
      className={`border-border transition-colors hover:bg-blue-50/70 dark:border-blue-400/10 dark:hover:bg-blue-500/10 ${striped ? "bg-slate-50/60 dark:bg-card" : ""} ${shown ? "" : "hidden print:table-row"}`}
      data-testid={`row-voucher-${v.voucherId}`}
    >
      <TableCell className="py-3 font-mono text-sm whitespace-nowrap text-muted-foreground">{dateFmt}</TableCell>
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
          <p className={`text-xs text-muted-foreground ${phone ? "wrap-break-word" : "truncate max-w-xs"}`}>{note}</p>
        )}
      </TableCell>
      <TableCell className="py-3 text-end font-mono text-sm">
        {v.totalDebit > 0 ? (
          <span className="text-foreground font-medium">{formatAmount(v.totalDebit)}</span>
        ) : (
          <span className="text-muted-foreground/40">—</span>
        )}
      </TableCell>
      <TableCell className="py-3 text-end font-mono text-sm">
        {v.totalCredit > 0 ? (
          <span className="text-foreground font-medium">{formatAmount(v.totalCredit)}</span>
        ) : (
          <span className="text-muted-foreground/40">—</span>
        )}
      </TableCell>
      <TableCell className="py-3 text-end font-mono text-sm font-semibold">
        {formatAmount(Math.abs(bal))}{" "}
        <span className="text-xs font-normal text-muted-foreground">{balanceSideLabel(bal, accountType)}</span>
      </TableCell>
    </TableRow>
  );
}
