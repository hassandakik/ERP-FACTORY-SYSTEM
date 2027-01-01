// Extracted from ./WorkbookBlock.tsx: the containers of one company or destination.
import type { ReactNode } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog, type gitMockupText } from "@/i18n/catalog/git-mockup";
import { cn } from "@/lib/utils";
import { fmtD, getRealRowBg, groupBySupplier, parseNum } from "./helpers";
import type { EnrichedContainerApi } from "./types";

type WorkbookLine =
  | { kind: "supplier"; name: string; count: number }
  | { kind: "container"; r: EnrichedContainerApi }
  | { kind: "total" };

interface WorkbookColumn {
  id: string;
  header: string;
  /** Shared widths keep columns aligned across every company and destination table. */
  width: number;
  className?: string | ((r: EnrichedContainerApi) => string | undefined);
  cell: (r: EnrichedContainerApi) => ReactNode;
  total?: ReactNode;
}

/** Suppliers get their own heading only when there is more than one. */
function workbookLines(rows: EnrichedContainerApi[]): WorkbookLine[] {
  const groups = groupBySupplier(rows);
  const lines: WorkbookLine[] =
    groups.length <= 1
      ? rows.map((r) => ({ kind: "container", r }))
      : groups.flatMap(({ name, rows: supplierRows }): WorkbookLine[] => [
          { kind: "supplier", name, count: supplierRows.length },
          ...supplierRows.map((r) => ({ kind: "container" as const, r })),
        ]);
  return rows.length > 0 ? [...lines, { kind: "total" }] : [];
}

const WRAP = "whitespace-normal break-words";

/** Where the container is and who is bringing it. */
function trackingColumns(t: typeof gitMockupText): WorkbookColumn[] {
  return [
    { id: "eta", header: "ETA", width: 76, cell: (r) => fmtD(r.eta) },
    {
      id: "truck",
      header: t("git-mockup.truck"),
      width: 90,
      className: "font-mono",
      cell: (r) => r.numberPlate ?? "—",
    },
    {
      id: "location",
      header: t("git-mockup.location"),
      width: 144,
      className: WRAP,
      cell: (r) => r.trackingLocation ?? "—",
    },
    { id: "border", header: t("git-mockup.borderDt"), width: 86, cell: (r) => fmtD(r.borderDate) },
    {
      id: "maxOffload",
      header: t("git-mockup.maxOffload"),
      width: 106,
      className: (r) => (r.isOverdue ? "text-destructive-soft-foreground font-bold" : undefined),
      cell: (r) => (
        <>
          {fmtD(r.maxOffloadDate)}
          {r.daysDelayed ? <span className="ms-1 text-[11px]">+{r.daysDelayed}d</span> : null}
        </>
      ),
    },
    {
      id: "docs",
      header: t("git-mockup.docsRcvd"),
      width: 96,
      cell: (r) =>
        r.docReceived ? (
          <CheckCircle2 className="h-3.5 w-3.5 text-success-soft-foreground mx-auto" />
        ) : (
          <XCircle className="h-3.5 w-3.5 text-destructive-soft-foreground mx-auto" />
        ),
    },
    {
      id: "transporter",
      header: t("git-mockup.transporter2"),
      width: 110,
      className: WRAP,
      cell: (r) => r.transporter ?? "—",
    },
  ];
}

function useWorkbookColumns(totals: { amount: number; fee: number; duty: number }): WorkbookColumn[] {
  const { t } = useModuleTranslation(gitMockupCatalog);
  const formatUsd = useDisplayUsdFormatter();
  const feeOrDash = (fee: number) => (fee > 0 ? formatUsd(fee, 0) : "—");
  return [
    {
      id: "container",
      header: t("git-mockup.ctr"),
      width: 120,
      className: "font-mono font-bold",
      cell: (r) => r.containerNumber,
    },
    {
      id: "supplier",
      header: t("git-mockup.supplier2"),
      width: 72,
      className: WRAP,
      cell: (r) => r.supplierCode ?? "—",
    },
    {
      id: "amount",
      header: "AMOUNT",
      width: 106,
      className: "font-semibold",
      cell: (r) => formatUsd(parseNum(r.grandTotal), 2),
      total: formatUsd(totals.amount, 2),
    },
    ...trackingColumns(t),
    {
      id: "fee",
      header: "FEE",
      width: 90,
      cell: (r) => feeOrDash(parseNum(r.transportFee)),
      total: feeOrDash(totals.fee),
    },
    { id: "agent", header: "AGENT", width: 70, className: WRAP, cell: (r) => r.agent ?? "—" },
    {
      id: "duty",
      header: "DUTY",
      width: 90,
      cell: (r) => feeOrDash(parseNum(r.dutyFee)),
      total: feeOrDash(totals.duty),
    },
    {
      id: "notes",
      header: "NOTES",
      width: 124,
      className: "max-w-40 truncate text-muted-foreground italic",
      cell: (r) => <span title={r.trackingDescription ?? undefined}>{r.trackingDescription ?? "—"}</span>,
    },
  ];
}

const SUPPLIER_CLASS =
  "px-3 py-2 text-[11px] font-bold uppercase tracking-widest text-brand-soft-foreground bg-brand-soft/70";

/** Turns a workbook column into a table column that also knows the supplier headings and the total line. */
function toTableColumn(
  column: WorkbookColumn,
  index: number,
  all: WorkbookColumn[],
  totalLabel: ReactNode
): DataTableColumn<WorkbookLine> {
  const fullWidth = all.reduce((sum, { width }) => sum + width, 0);
  const isLead = index === 0;
  const noTotal = column.total === undefined;
  return {
    id: column.id,
    header: column.header,
    align: "center",
    width: `${(column.width / fullWidth) * 100}%`,
    headerClassName: "py-1 px-2 font-semibold",
    colSpan: (line) => (line.kind === "supplier" && !isLead ? 0 : 1),
    cellProps: (line) => {
      if (line.kind === "supplier") return { colSpan: all.length };
      return line.kind === "total" && noTotal && !isLead ? { "data-mobile-cell": "hidden" } : {};
    },
    className: (line) => {
      if (line.kind === "supplier") return SUPPLIER_CLASS;
      if (line.kind === "total") return "py-1 px-2";
      return cn("py-0.5 px-2", typeof column.className === "function" ? column.className(line.r) : column.className);
    },
    cell: (line) => {
      if (line.kind === "container") return column.cell(line.r);
      if (!isLead) return column.total ?? "";
      return line.kind === "total" ? totalLabel : `${line.name} — ${line.count}`;
    },
  };
}

export function WorkbookTable({
  rows,
  totals,
  totalLabel,
  totalClassName,
}: {
  rows: EnrichedContainerApi[];
  totals: { amount: number; fee: number; duty: number };
  totalLabel: ReactNode;
  totalClassName: string;
}) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  const columns = useWorkbookColumns(totals);
  return (
    <DataTable
      rows={workbookLines(rows)}
      rowKey={(line) => (line.kind === "container" ? line.r.id : line.kind === "total" ? "total" : `sup-${line.name}`)}
      emptyMessage={t("git-mockup.noContainers")}
      wrapperClassName="rounded-none border-0"
      className="md:min-w-[1280px] table-fixed whitespace-nowrap text-xs"
      rowProps={(line) => {
        if (line.kind === "total") return { className: totalClassName };
        if (line.kind === "supplier") return { className: "border-t border-brand-soft-border" };
        return { className: cn("transition-colors hover:bg-chart-4/10", getRealRowBg(line.r)) };
      }}
      columns={columns.map((column, index, all) => toTableColumn(column, index, all, totalLabel))}
    />
  );
}
