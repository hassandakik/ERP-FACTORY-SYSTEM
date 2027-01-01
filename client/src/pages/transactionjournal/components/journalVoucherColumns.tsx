import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { DataTableColumn } from "@/components/ui/data-table";
import { transactionJournalText } from "@/i18n/catalog/transaction-journal";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { JournalVoucher } from "../types";
import type { TransactionJournalModel } from "../useTransactionJournalModel";
import { companyColor, formatAmount } from "../utils";
import { groupBreaks, RowActions, typeGroupKey, voucherGroupLabel } from "./JournalVoucherListParts";
import { VoucherTypeBadge } from "./VoucherTypeBadge";

/** A line of the list: a voucher, or the company or voucher-type heading over the run it starts. */
interface JournalRow {
  kind: "company" | "type" | "voucher";
  voucher: JournalVoucher;
}

export function journalRows(vouchers: JournalVoucher[]): JournalRow[] {
  return vouchers.flatMap((voucher, index): JournalRow[] => {
    const { newCompany, newType } = groupBreaks(vouchers, index);
    return [
      ...(newCompany ? [{ kind: "company", voucher } as const] : []),
      ...(newType ? [{ kind: "type", voucher } as const] : []),
      { kind: "voucher", voucher },
    ];
  });
}

export const journalRowKey = ({ kind, voucher }: JournalRow) =>
  `${kind}-${voucher.entryType || "voucher"}-${voucher.id}`;

export function journalRowProps({ kind, voucher }: JournalRow, faded: boolean) {
  if (kind === "company") {
    return {
      className: "border-t-2 border-brand-soft-border bg-brand-soft hover:bg-brand-soft",
      "data-testid": `row-company-group-${voucher.companyId}`,
    };
  }
  if (kind === "type") {
    return {
      className: "bg-muted/90 hover:bg-muted/90 dark:bg-white/[0.035] dark:hover:bg-white/[0.035]",
      "data-testid": `row-type-group-${voucher.companyId}-${typeGroupKey(voucher.voucherType)}`,
    };
  }
  return {
    className: cn("border-b border-border transition-colors hover:bg-brand-soft/60", faded && "opacity-50"),
    "data-testid": `row-voucher-${voucher.id}`,
  };
}

const HEADING = "text-[11px] font-bold uppercase tracking-wide text-muted-foreground";

function CompanyTag({ voucher }: { voucher: JournalVoucher }) {
  return (
    <span
      className={`inline-block max-w-[140px] truncate rounded-md px-2 py-1 text-xs font-semibold ${companyColor(voucher.companyId)}`}
    >
      {voucher.companyName}
    </span>
  );
}

function VoucherKind({ voucher }: { voucher: JournalVoucher }) {
  return (
    <div className="flex items-center gap-1 flex-wrap">
      <VoucherTypeBadge
        type={voucher.voucherType}
        label={voucher.isImportedPo ? transactionJournalText("transaction-journal.importPo") : undefined}
      />
      {voucher.optional && (
        <Badge variant="outline" className="text-xs">
          {transactionJournalText("transaction-journal.optional")}
        </Badge>
      )}
      {voucher.deletedAt && (
        <Badge variant="destructive" className="text-xs">
          {transactionJournalText("transaction-journal.deleted")}
        </Badge>
      )}
    </div>
  );
}

function FirstCell({ kind, voucher }: JournalRow) {
  if (kind === "voucher") return <>{formatDate(voucher.voucherDate)}</>;
  if (kind === "type") return <>{voucherGroupLabel(voucher.voucherType)}</>;
  return (
    <span className={`inline-block rounded-md px-2.5 py-1 text-xs font-bold ${companyColor(voucher.companyId)}`}>
      {voucher.companyName}
    </span>
  );
}

const FIRST_CELL_CLASS = {
  company: "py-2.5",
  type: "py-1.5 ps-6 text-[11px] font-bold uppercase tracking-wide text-muted-foreground",
  voucher: "whitespace-nowrap py-2.5 text-xs font-medium text-muted-foreground",
} as const;

export function journalVoucherColumns(model: TransactionJournalModel): DataTableColumn<JournalRow>[] {
  const { hideAmounts } = model;
  // A heading fills its whole line.
  const voucherOnly = { rowSpan: (row: JournalRow) => (row.kind === "voucher" ? 1 : 0) };
  return [
    {
      id: "date",
      header: transactionJournalText("transaction-journal.date"),
      headerClassName: `w-[110px] ${HEADING}`,
      className: (row) => FIRST_CELL_CLASS[row.kind],
      cellProps: (row) => ({ colSpan: row.kind === "voucher" ? undefined : hideAmounts ? 5 : 6 }),
      cell: (row) => <FirstCell {...row} />,
    },
    {
      id: "company",
      header: transactionJournalText("transaction-journal.company"),
      headerClassName: `w-[150px] ${HEADING}`,
      cell: ({ voucher }) => <CompanyTag voucher={voucher} />,
      ...voucherOnly,
    },
    {
      id: "type",
      header: transactionJournalText("transaction-journal.type"),
      headerClassName: `w-[160px] ${HEADING}`,
      cell: ({ voucher }) => <VoucherKind voucher={voucher} />,
      ...voucherOnly,
    },
    {
      id: "description",
      header: transactionJournalText("transaction-journal.description"),
      headerClassName: HEADING,
      className: "max-w-xs py-2.5 text-sm text-foreground",
      cell: ({ voucher }) => (
        <div className="flex items-center gap-1 truncate">
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60 rtl:-scale-x-100" />
          <span className="truncate">{voucher.description || voucher.narration || "—"}</span>
        </div>
      ),
      ...voucherOnly,
    },
    ...(hideAmounts
      ? []
      : [
          {
            id: "amount",
            header: transactionJournalText("transaction-journal.amount"),
            headerClassName: `w-[130px] ${HEADING}`,
            align: "end",
            className: "py-2.5 font-mono text-sm font-semibold tabular-nums text-foreground dark:text-white",
            cell: ({ voucher }) => (
              <>
                <span className="text-xs text-muted-foreground me-1">{voucher.currency}</span>
                {formatAmount(voucher.totalAmount)}
              </>
            ),
            ...voucherOnly,
          } satisfies DataTableColumn<JournalRow>,
        ]),
    {
      id: "actions",
      header: transactionJournalText("transaction-journal.actions"),
      headerClassName: `w-[120px] ${HEADING}`,
      align: "center",
      cell: ({ voucher }) => (
        <div className="flex items-center justify-center gap-0.5">
          <RowActions voucher={voucher} model={model} suffix="" />
        </div>
      ),
      ...voucherOnly,
    },
  ];
}
