import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import type { DataTableColumn } from "@/components/ui/data-table";
import { transporterstatementText } from "@/i18n/catalog/transporterstatement";
import { cn } from "@/lib/utils";
import { DueDateCell } from "./components/DueDateCell";
import { StatusBadge } from "./components/StatusBadge";
import { statementLabels, type statementFields } from "./statementHeaders";
import type { useTransporterStatementModel } from "./TransporterStatementModel";
import type { StatementRow } from "./types";
import { today } from "./utils";

type Model = ReturnType<typeof useTransporterStatementModel>;
type Field = (typeof statementFields)[number];

/** A line of the statement: an entry, or the balance before the first or after the last one. */
export type StatementLine = { kind: "opening" } | { kind: "entry"; entry: StatementRow } | { kind: "closing" };

export function statementLines(statement: Model["statement"], rows: readonly StatementRow[]): StatementLine[] {
  return [
    ...(statement ? [{ kind: "opening" } as const] : []),
    ...rows.map((entry) => ({ kind: "entry", entry }) as const),
    ...(statement?.rows && statement.rows.length > 0 ? [{ kind: "closing" } as const] : []),
  ];
}

export function statementLineProps(line: StatementLine, printCopy: boolean) {
  if (line.kind === "opening") return { className: "bg-muted/30 text-xs text-muted-foreground italic" };
  if (line.kind === "closing") return { className: "bg-muted/30 font-semibold text-xs summary-row" };
  const { entry } = line;
  const isOverdue = entry.dateToBePaid && entry.dateToBePaid < today() && entry.status && entry.status !== "paid";
  return {
    className: cn(isOverdue && "bg-destructive/5", entry.status === "paid" && "opacity-50"),
    "data-testid": printCopy ? undefined : `row-statement-${entry.id}`,
  };
}

const balanceTone = (balance: number, zero: string) =>
  balance > 0 ? "text-warning-soft-foreground" : balance < 0 ? "text-success-soft-foreground" : zero;

function ContainerOrPlate({ entry }: { entry: StatementRow }) {
  if (entry.numberPlate) {
    return (
      <Badge variant="outline" className="font-mono text-xs">
        {entry.numberPlate}
      </Badge>
    );
  }
  return <span className="text-xs text-muted-foreground">{entry.containerNumber || "—"}</span>;
}

function DueDate({ entry, m, printCopy }: { entry: StatementRow; m: Model; printCopy: boolean }) {
  if (!m.isViewer && !printCopy) return <DueDateCell row={entry} onSave={m.handleDueDateSave} />;
  return (
    <span className="text-sm">
      {entry.dateToBePaid ? m.formatDate(entry.dateToBePaid) : "—"}
      {printCopy && !m.isViewer && entry.dateToBePaid && entry.hasManualDueDate && (
        <span className="ms-1 text-xs text-muted-foreground">
          {transporterstatementText("transporterstatement.manual")}
        </span>
      )}
    </span>
  );
}

function ClosingBalance({ balance, side }: { balance: string; side: number }) {
  return (
    <>
      {balance}
      {side !== 0 && (
        <span className="ms-1 font-normal text-xs text-muted-foreground">
          {transporterstatementText(side > 0 ? "transporterstatement.cr" : "transporterstatement.dr")}
        </span>
      )}
    </>
  );
}

interface StatementCells {
  entry: (entry: StatementRow) => ReactNode;
  entryClass: string | ((entry: StatementRow) => string);
  opening?: ReactNode;
  openingClass?: string;
  closing?: ReactNode;
  closingClass?: string;
}

/** One statement column: how it reads on the opening line, an entry and the closing line. */
function statementColumn(
  id: Field,
  heading: ReactNode,
  cells: StatementCells,
  look: Pick<DataTableColumn<StatementLine>, "align" | "headerClassName"> = {}
): DataTableColumn<StatementLine> {
  return {
    id,
    header: statementLabels[id],
    headerMenu: heading,
    ...look,
    className: (line) => {
      if (line.kind === "opening") return cells.openingClass;
      if (line.kind === "closing") return cells.closingClass;
      return typeof cells.entryClass === "string" ? cells.entryClass : cells.entryClass(line.entry);
    },
    cell: (line) => {
      if (line.kind === "opening") return cells.opening ?? "";
      if (line.kind === "closing") return cells.closing ?? "";
      return cells.entry(line.entry);
    },
  };
}

/** Debit, credit and the running balance, with the opening and closing amounts. */
function amountColumns({
  m,
  heading,
  displayAmount,
}: {
  m: Model;
  heading: (field: Field) => ReactNode;
  displayAmount: (value: string) => string;
}): DataTableColumn<StatementLine>[] {
  const balance = (value: string | null | undefined) => (value == null || value === "" ? "—" : displayAmount(value));
  const amount = (value: string | null) => (value && Number(value) !== 0 ? displayAmount(value) : "");
  const wide = { align: "end", headerClassName: "w-[110px]" } as const;
  return [
    statementColumn(
      "debit",
      heading("debit"),
      {
        entry: (entry) => amount(entry.debit),
        entryClass: "tabular-nums text-sm text-destructive",
        closing: balance(String(m.stats?.totalDebit ?? 0)),
        closingClass: "tabular-nums text-destructive",
      },
      wide
    ),
    statementColumn(
      "credit",
      heading("credit"),
      {
        entry: (entry) => amount(entry.credit),
        entryClass: "tabular-nums text-sm text-success-soft-foreground",
        closing: balance(String(m.stats?.totalCredit ?? 0)),
        closingClass: "tabular-nums text-success-soft-foreground",
      },
      wide
    ),
    statementColumn(
      "balance",
      heading("balance"),
      {
        entry: (entry) => balance(entry.runningBalance),
        entryClass: (entry) =>
          cn(
            "tabular-nums text-sm font-medium",
            balanceTone(parseFloat(entry.runningBalance), "text-muted-foreground")
          ),
        opening: balance(m.statement?.openingBalance),
        openingClass: "tabular-nums font-medium text-foreground not-italic",
        closing: <ClosingBalance balance={balance(m.statement?.closingBalance)} side={m.closingBal} />,
        closingClass: cn("tabular-nums", balanceTone(m.closingBal, "")),
      },
      { align: "end", headerClassName: "w-[120px]" }
    ),
  ];
}

export function statementTableColumns({
  m,
  printCopy,
  renderHeader,
  displayAmount,
}: {
  m: Model;
  printCopy: boolean;
  renderHeader?: (field: Field, surface: "desktop") => ReactNode;
  displayAmount: (value: string) => string;
}): DataTableColumn<StatementLine>[] {
  const heading = (field: Field) => renderHeader?.(field, "desktop");
  return [
    statementColumn(
      "date",
      heading("date"),
      { entry: (entry) => m.formatDate(entry.date), entryClass: "text-sm tabular-nums whitespace-nowrap" },
      { headerClassName: "w-[90px]" }
    ),
    statementColumn("description", heading("description"), {
      entry: (entry) => (
        <div className="truncate" title={entry.description}>
          {entry.description || entry.narration || entry.voucherNumber}
        </div>
      ),
      entryClass: "text-sm max-w-[260px]",
      opening: transporterstatementText("transporterstatement.openingBalance"),
      closing: transporterstatementText("transporterstatement.closingBalance"),
      closingClass: "text-muted-foreground italic",
    }),
    statementColumn(
      "plate",
      heading("plate"),
      { entry: (entry) => <ContainerOrPlate entry={entry} />, entryClass: "text-sm" },
      { headerClassName: "w-[110px]" }
    ),
    ...amountColumns({ m, heading, displayAmount }),
    statementColumn(
      "due",
      heading("due"),
      { entry: (entry) => <DueDate entry={entry} m={m} printCopy={printCopy} />, entryClass: "" },
      { headerClassName: "w-[150px]" }
    ),
    statementColumn(
      "status",
      heading("status"),
      {
        entry: (entry) => <StatusBadge status={entry.status} paidAmount={entry.paidAmount} total={entry.credit} />,
        entryClass: "",
      },
      { headerClassName: "w-[110px]" }
    ),
  ];
}
