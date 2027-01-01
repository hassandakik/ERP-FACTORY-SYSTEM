// Extracted from ./LedgerVoucherEntries.tsx
import type { ViewVoucherEntry, Voucher, DaybookUser, TransferDetailData } from ".././types";
import { isSingleAmountVoucherType, txCurrencyLabel } from "./utils";
import { DaybookMessage, daybookText } from "@/i18n/catalog/daybook";
import { erpInterfaceLabelsCatalog } from "@/i18n/catalog/erp-interface-labels";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { formatCount } from "@/lib/format";

const AMOUNT = { numeric: true, className: "font-mono", footerClassName: "font-mono font-bold" } as const;

export interface LedgerVoucherEntriesProps {
  selectedVoucher: Voucher;
  viewVoucherEntries: ViewVoucherEntry[];
  isPOSUser: boolean;
  isStockTransferType: boolean;
  transferDetail: TransferDetailData | null;
  cashAccountBalance: string;
  entryBalances: Record<number, string>;
  formatAmount: (amt: number | string | null | undefined) => string;
  resolveEntryName: (entry: ViewVoucherEntry) => string;
  user: DaybookUser | null | undefined;
}

/** Phone cards drop the empty side, so each entry shows only its own amount. */
const emptySide = (amount: string) => (parseFloat(amount) > 0 ? {} : { "data-mobile-cell": "hidden" });

/** A payment lists what was paid, a receipt what came in; the cash side is left out. */
function displayedEntries(voucherType: string, entries: ViewVoucherEntry[]) {
  if (!isSingleAmountVoucherType(voucherType)) return entries;
  if (voucherType === "Payment") return entries.filter((entry) => parseFloat(entry.debitAmount || "0") > 0);
  if (voucherType === "Receipt") return entries.filter((entry) => parseFloat(entry.creditAmount || "0") > 0);
  return entries;
}

/** The one amount of a payment or receipt line, with its own currency when that differs. */
function SingleAmount({
  entry,
  formatAmount,
}: { entry: ViewVoucherEntry } & Pick<LedgerVoucherEntriesProps, "formatAmount">) {
  return (
    <>
      {formatAmount(Math.max(parseFloat(entry.debitAmount || "0"), parseFloat(entry.creditAmount || "0")))}
      {txCurrencyLabel(entry) && <div className="text-xs text-muted-foreground mt-0.5">{txCurrencyLabel(entry)}</div>}
    </>
  );
}

/** The accounts of a voucher: one amount each for a payment or receipt, debit and credit for the rest. */
export function AccountEntriesTable({
  selectedVoucher,
  viewVoucherEntries,
  entryBalances,
  formatAmount,
  resolveEntryName,
}: Pick<
  LedgerVoucherEntriesProps,
  "selectedVoucher" | "viewVoucherEntries" | "entryBalances" | "formatAmount" | "resolveEntryName"
>) {
  const { t } = useModuleTranslation(erpInterfaceLabelsCatalog);
  const isSingleAmount = isSingleAmountVoucherType(selectedVoucher.voucherType);
  const showEntryBalances = selectedVoucher.voucherType === "Journal";

  const total = (side: "debitAmount" | "creditAmount") =>
    viewVoucherEntries.reduce((sum, entry) => sum + parseFloat(entry[side] || "0"), 0);
  const sideColumn = (
    id: string,
    header: string,
    side: "debitAmount" | "creditAmount",
    amountOf: (entry: ViewVoucherEntry, formatAmount: LedgerVoucherEntriesProps["formatAmount"]) => React.ReactNode
  ): DataTableColumn<ViewVoucherEntry> => ({
    ...AMOUNT,
    id,
    header,
    cellProps: (entry) => emptySide(entry[side]),
    cell: (entry) => amountOf(entry, formatAmount),
    footer: formatAmount(total(side)),
  });

  return (
    <DataTable
      rows={displayedEntries(selectedVoucher.voucherType, viewVoucherEntries)}
      rowKey={(entry) => entry.id}
      emptyMessage=""
      footerWhenEmpty
      columns={[
        {
          id: "account",
          header: t("erp-interface-labels.account"),
          cell: (entry) => (
            <>
              <div className="font-medium">{resolveEntryName(entry)}</div>
              {renderEntryBalance(isSingleAmount, showEntryBalances, entryBalances, entry, formatAmount)}
              {entry.narration && (
                <div className="text-xs text-muted-foreground/80 mt-0.5 italic">{entry.narration}</div>
              )}
            </>
          ),
          footer: t("erp-interface-labels.total"),
        },
        isSingleAmount && {
          ...AMOUNT,
          id: "amount",
          header: t("erp-interface-labels.amount"),
          cell: (entry) => <SingleAmount entry={entry} formatAmount={formatAmount} />,
          footer: formatAmount(Math.max(total("debitAmount"), total("creditAmount"))),
        },
        !isSingleAmount && sideColumn("debit", t("erp-interface-labels.debit"), "debitAmount", getEntryDebitAmount),
        !isSingleAmount && sideColumn("credit", t("erp-interface-labels.credit"), "creditAmount", getEntryCreditAmount),
        // The card title already shows the narration under the account.
        !isSingleAmount && {
          id: "narration",
          header: daybookText("daybook.narration"),
          phone: "hidden",
          className: "text-sm text-muted-foreground",
          cell: (entry) => entry.narration || "-",
        },
      ]}
    />
  );
}

function getEntryCreditAmount(
  entry: ViewVoucherEntry,
  formatAmount: (amt: number | string | null | undefined) => string
) {
  if (!(parseFloat(entry.creditAmount) > 0)) return "-";
  return (
    <div>
      {formatAmount(entry.creditAmount)}
      {txCurrencyLabel(entry) && parseFloat(entry.transactionCreditAmount || "0") > 0 && (
        <div className="text-xs text-muted-foreground mt-0.5">{transactionCredit(entry)}</div>
      )}
    </div>
  );
}

function transactionCredit(entry: ViewVoucherEntry) {
  const credit = parseFloat(entry.transactionCreditAmount || "0");
  if (!credit || !entry.transactionCurrency || entry.transactionCurrency === "USD") return null;
  if (entry.transactionCurrency === "CFA") return `CFA ${formatCount(credit)}`;
  return `${entry.transactionCurrency} ${credit.toFixed(2)}`;
}

function getEntryDebitAmount(
  entry: ViewVoucherEntry,
  formatAmount: (amt: number | string | null | undefined) => string
) {
  return parseFloat(entry.debitAmount) > 0 ? (
    <div>
      {formatAmount(entry.debitAmount)}
      {txCurrencyLabel(entry) && parseFloat(entry.transactionDebitAmount || "0") > 0 && (
        <div className="text-xs text-muted-foreground mt-0.5">{txCurrencyLabel(entry)}</div>
      )}
    </div>
  ) : (
    "-"
  );
}

function renderEntryBalance(
  isSingleAmount: boolean,
  showEntryBalances: boolean,
  entryBalances: Record<number, string>,
  entry: ViewVoucherEntry,
  formatAmount: (amt: number | string | null | undefined) => string
) {
  return (
    (isSingleAmount || showEntryBalances) &&
    entryBalances[entry.id] !== undefined && (
      <div className="text-xs text-muted-foreground mt-0.5">
        <DaybookMessage k="daybook.balance" params={{ entryBalances: formatAmount(entryBalances[entry.id] ?? "0") }} />
      </div>
    )
  );
}
