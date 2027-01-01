import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { DataTableColumn } from "@/components/ui/data-table";
import { transactionJournalText } from "@/i18n/catalog/transaction-journal";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { JournalVoucher } from "../types";
import type { TransactionJournalModel } from "../useTransactionJournalModel";
import { companyColor, formatAmount } from "../utils";
import { RowActions } from "./JournalVoucherListParts";
import { VoucherTypeBadge } from "./VoucherTypeBadge";

export const journalRowKey = (voucher: JournalVoucher) => `${voucher.entryType || "voucher"}-${voucher.id}`;

export const journalRowProps = (voucher: JournalVoucher, faded: boolean) => ({
  className: cn("border-b border-border transition-colors hover:bg-muted/40", faded && "opacity-50"),
  "data-testid": `row-voucher-${voucher.id}`,
});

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

export function journalVoucherColumns(model: TransactionJournalModel): DataTableColumn<JournalVoucher>[] {
  const { hideAmounts } = model;
  return [
    {
      id: "date",
      header: transactionJournalText("transaction-journal.date"),
      headerClassName: "w-[110px]",
      className: "whitespace-nowrap py-2.5 text-xs font-medium text-muted-foreground",
      cell: (voucher) => formatDate(voucher.voucherDate),
    },
    {
      id: "company",
      header: transactionJournalText("transaction-journal.company"),
      headerClassName: "w-[150px]",
      cell: (voucher) => <CompanyTag voucher={voucher} />,
    },
    {
      id: "type",
      header: transactionJournalText("transaction-journal.type"),
      headerClassName: "w-[160px]",
      cell: (voucher) => <VoucherKind voucher={voucher} />,
    },
    {
      id: "description",
      header: transactionJournalText("transaction-journal.description"),
      className: "max-w-xs py-2.5 text-sm text-foreground",
      cell: (voucher) => (
        <div className="flex items-center gap-1 truncate">
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60 rtl:-scale-x-100" />
          <span className="truncate">{voucher.description || voucher.narration || "—"}</span>
        </div>
      ),
    },
    ...(hideAmounts
      ? []
      : [
          {
            id: "amount",
            header: transactionJournalText("transaction-journal.amount"),
            headerClassName: "w-[130px]",
            align: "end",
            className: "py-2.5 font-mono text-sm font-semibold tabular-nums text-foreground dark:text-white",
            cell: (voucher) => (
              <>
                <span className="text-xs text-muted-foreground me-1">{voucher.currency}</span>
                {formatAmount(voucher.totalAmount)}
              </>
            ),
          } satisfies DataTableColumn<JournalVoucher>,
        ]),
    {
      id: "actions",
      header: transactionJournalText("transaction-journal.actions"),
      headerClassName: "w-[120px]",
      align: "center",
      cell: (voucher) => (
        <div className="flex items-center justify-center gap-0.5">
          <RowActions voucher={voucher} model={model} suffix="" />
        </div>
      ),
    },
  ];
}
