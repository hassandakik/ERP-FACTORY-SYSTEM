// Rows and columns of ./AgentStatementTransactionsTable.tsx.
import type { ReactNode } from "react";
import { ArrowRightLeft } from "lucide-react";
import { formatDate } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import type { DataTableColumn } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/page-state";
import { drCrClass } from "@/lib/balanceSide";
import { AgentsMessage, agentsText } from "@/i18n/catalog/agents";
import { balanceSideLabel, type GroupedVoucher } from "./agentStatementMath";
import { voucherBadgeClass } from "./AgentStatementPanelTypes";

/** The statement as it reads: opening balance, vouchers (or a note that there are none), closing balance. */
export type AgentStatementLine =
  | { kind: "opening" | "noMatches" | "empty" | "closing" }
  | { kind: "voucher"; voucher: GroupedVoucher; striped: boolean };

export function agentStatementLines(vouchers: GroupedVoucher[], noMatches: boolean): AgentStatementLine[] {
  const lines: AgentStatementLine[] = [{ kind: "opening" }];
  if (noMatches) lines.push({ kind: "noMatches" });
  if (vouchers.length === 0) return [...lines, { kind: "empty" }];
  return [
    ...lines,
    ...vouchers.map((voucher, index) => ({ kind: "voucher" as const, voucher, striped: index % 2 === 1 })),
    { kind: "closing" },
  ];
}

const LINE_CLASS = {
  opening: "bg-muted/90 hover:bg-muted/90 dark:bg-card dark:hover:bg-card",
  noMatches: "print:hidden",
  empty: "",
  closing:
    "border-t-2 border-brand-soft-border bg-brand-soft/75 hover:bg-brand-soft/75 dark:bg-card dark:hover:bg-card",
};

/** A voucher hidden by a column rule stays in the printed statement. */
export function agentStatementRowProps(line: AgentStatementLine, shownIds: ReadonlySet<number>) {
  if (line.kind !== "voucher")
    return {
      className: LINE_CLASS[line.kind],
      "data-testid": line.kind === "opening" || line.kind === "closing" ? `row-${line.kind}-balance` : undefined,
    };
  const { voucher, striped } = line;
  const hidden = shownIds.has(voucher.voucherId) ? "" : "hidden print:table-row";
  return {
    className: `border-border transition-colors hover:bg-primary/5 ${striped ? "bg-muted/30" : ""} ${hidden}`,
    "data-testid": `row-voucher-${voucher.voucherId}`,
  };
}

interface StatementColumnOptions {
  phone: boolean;
  accountType: string;
  formatAmount: (value: number) => string;
  opening: { debit: string; credit: string; balance: number; side: "Dr" | "Cr" };
  closing: { debit: number; credit: number; balance: number; side: "Dr" | "Cr" };
}

const isMessage = (line: AgentStatementLine) => line.kind === "noMatches" || line.kind === "empty";
const isNotVoucher = (line: AgentStatementLine) => line.kind !== "voucher";

function VoucherDate({ voucher }: { voucher: GroupedVoucher }) {
  return <>{formatDate(new Date(voucher.voucherDate.split("T")[0] + "T00:00:00"))}</>;
}

function LeadCell({ line }: { line: AgentStatementLine }): ReactNode {
  switch (line.kind) {
    case "voucher":
      return <VoucherDate voucher={line.voucher} />;
    case "opening":
      return <AgentsMessage k="agents.openingBalance" />;
    case "closing":
      return <AgentsMessage k="agents.closingBalance" />;
    case "noMatches":
      return <AgentsMessage k="agents.noRowsMatchTheColumnFilters" />;
    default:
      return (
        <EmptyState
          icon={ArrowRightLeft}
          title={agentsText("agents.noTransactions")}
          description={agentsText("agents.noActivityInThisPeriod")}
        />
      );
  }
}

function leadClass(line: AgentStatementLine) {
  if (line.kind === "voucher") return "py-3 font-mono text-sm whitespace-nowrap text-muted-foreground";
  if (line.kind === "noMatches") return "py-6 text-center text-sm text-muted-foreground";
  if (line.kind === "empty") return undefined;
  return "py-3 text-xs font-bold text-muted-foreground uppercase tracking-wider";
}

/** Date, type and details; the balance rows and the messages spread over these columns. */
function detailColumns(phone: boolean): DataTableColumn<AgentStatementLine>[] {
  return [
    {
      id: "date",
      header: agentsText("agents.date"),
      width: "120px",
      className: leadClass,
      cellProps: (line) => (line.kind === "voucher" ? {} : { colSpan: isMessage(line) ? 6 : 3 }),
      cell: (line) => <LeadCell line={line} />,
    },
    {
      id: "type",
      header: agentsText("agents.type"),
      width: "110px",
      className: "py-3",
      colSpan: (line) => (isNotVoucher(line) ? 0 : 1),
      cell: (line) =>
        line.kind === "voucher" && (
          <Badge
            variant="secondary"
            className={`text-xs no-default-active-elevate font-semibold ${voucherBadgeClass(line.voucher.voucherType)}`}
          >
            {line.voucher.voucherType}
          </Badge>
        ),
    },
    {
      id: "particulars",
      header: agentsText("agents.particulars"),
      className: "py-3",
      colSpan: (line) => (isNotVoucher(line) ? 0 : 1),
      cell: (line) => {
        const note =
          line.kind === "voucher" && (line.voucher.narration?.trim() || line.voucher.voucherDescription?.trim());
        if (!note) return "";
        return (
          <p className={`text-xs text-muted-foreground ${phone ? "wrap-break-word" : "truncate max-w-xs"}`}>{note}</p>
        );
      },
    },
  ];
}

function VoucherAmount({ amount, formatAmount }: { amount: number; formatAmount: (value: number) => string }) {
  if (amount > 0) return <span className="text-foreground font-medium">{formatAmount(amount)}</span>;
  return <span className="text-muted-foreground/40">—</span>;
}

export function agentStatementColumns(options: StatementColumnOptions): DataTableColumn<AgentStatementLine>[] {
  const { phone, accountType, formatAmount, opening, closing } = options;
  const amountClass = (line: AgentStatementLine) =>
    `py-3 font-mono text-sm ${line.kind === "closing" ? "font-semibold text-foreground" : ""}`;
  const amountColumn = (
    side: "debit" | "credit",
    header: string,
    amountOf: (voucher: GroupedVoucher) => number
  ): DataTableColumn<AgentStatementLine> => ({
    id: side,
    header,
    numeric: true,
    width: "130px",
    className: amountClass,
    colSpan: (line) => (isMessage(line) ? 0 : 1),
    cell: (line) => {
      if (line.kind === "voucher") return <VoucherAmount amount={amountOf(line.voucher)} formatAmount={formatAmount} />;
      return line.kind === "opening" ? opening[side] : formatAmount(closing[side]);
    },
  });
  return [
    ...detailColumns(phone),
    amountColumn("debit", agentsText("agents.debit"), (voucher) => voucher.totalDebit),
    amountColumn("credit", agentsText("agents.credit"), (voucher) => voucher.totalCredit),
    {
      id: "balance",
      header: agentsText("agents.balance"),
      numeric: true,
      width: "145px",
      colSpan: (line) => (isMessage(line) ? 0 : 1),
      className: (line) =>
        `py-3 font-mono text-sm ${line.kind === "closing" ? `font-bold ${drCrClass(closing.side)}` : "font-semibold"}`,
      cell: (line) => {
        if (line.kind === "closing")
          return (
            <>
              {formatAmount(closing.balance)}{" "}
              <span className={`text-xs font-normal ${drCrClass(closing.side)}`}>{closing.side}</span>
            </>
          );
        const balance = line.kind === "voucher" ? (line.voucher.runningBalance ?? 0) : opening.balance;
        return (
          <>
            {formatAmount(Math.abs(balance))}{" "}
            <span className="text-xs font-normal text-muted-foreground">
              {line.kind === "voucher" ? balanceSideLabel(balance, accountType) : opening.side}
            </span>
          </>
        );
      },
    },
  ];
}
