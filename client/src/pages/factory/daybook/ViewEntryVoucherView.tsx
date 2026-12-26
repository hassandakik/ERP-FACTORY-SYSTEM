import { formatTxType } from "./daybookUtils";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
// Extracted from ./ViewEntryModal.tsx: the voucher-backed view.
import { EmptyState } from "@/components/ui/page-state";
import { DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { formatDaybookViewAmount } from "./daybookViewMoney";
import { getVoucherViewingAmounts } from "./voucherViewingAmounts";
import { DaybookEntryAmount } from "./DaybookEntryAmount";
import type { DaybookEntry } from "./types";
import { apiNumber } from "./entry-views/types";
import { formatDaybookDescription } from "./daybookUtils";

import type { ViewEntryModalModel } from "./ViewEntryModalModel";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

export function ViewEntryVoucherView({
  m,
  entry,
  formatDisplayDate,
}: {
  m: ViewEntryModalModel;
  entry: DaybookEntry;
  formatDisplayDate: (d: string) => string;
}) {
  const { t, tNode } = useModuleTranslation(factoryBooksCatalog);
  const { viewEntries, badgeVariant, badgeClass, displayCurrentBalance, sourceBalance, entryBalances } = m;
  const projection = useUsdReportProjection();
  const getVoucherType = () =>
    entry.txType === "PAYMENT"
      ? "Payment"
      : entry.txType === "RECEIPT"
        ? "Receipt"
        : entry.txType === "JOURNAL"
          ? "Journal"
          : entry.txType;
  const voucherType = getVoucherType();
  const isPayment = voucherType === "Payment";
  const isReceipt = voucherType === "Receipt";
  const isJournal = voucherType === "Journal";
  const isPaymentOrReceipt = isPayment || isReceipt;
  // Source account: For Payment = credit entry (cash going OUT), For Receipt = debit entry (cash coming IN)
  const sourceEntry = isPayment
    ? viewEntries.find((e) => apiNumber(e.creditAmount) > 0)
    : isReceipt
      ? viewEntries.find((e) => apiNumber(e.debitAmount) > 0)
      : null;

  const { totalDebit, totalCredit, totalAmount, formatSide } = getVoucherViewingAmounts(
    viewEntries,
    entry.currencyCode,
    voucherType,
    projection
  );

  // Display entries: Payment = debit side only, Receipt = credit side only, Journal = all
  const displayEntries = isPayment
    ? viewEntries.filter((e) => apiNumber(e.debitAmount) > 0)
    : isReceipt
      ? viewEntries.filter((e) => apiNumber(e.creditAmount) > 0)
      : viewEntries;

  const renderPaymentOrJournalDetails = createRenderPaymentOrJournalDetails({ isPaymentOrReceipt, isJournal });
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("factory-books.voucherDetails")}</DialogTitle>
        <DialogDescription>{t("factory-books.viewVoucherInformation")}</DialogDescription>
      </DialogHeader>
      <div className="space-y-4 md:space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <p className="text-sm text-muted-foreground">{uiLabel("date")}</p>
            <p className="font-medium">{formatDisplayDate(entry.txDate + "T00:00:00")}</p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">{uiLabel("type")}</p>
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant={badgeVariant} className={badgeClass}>
                {formatTxType(entry.txType)}
              </Badge>
              {entry.optional && <span className="text-sm text-muted-foreground">{uiLabel("optional")}</span>}
            </div>
          </div>
        </div>
        <div>
          <p className="text-sm text-muted-foreground mb-1">{uiLabel("description")}</p>
          <p className="text-sm font-medium">{formatDaybookDescription(entry)}</p>
        </div>

        {/* Paid From / Received In card — Payment and Receipt only */}
        {isPaymentOrReceipt && sourceEntry && (
          <div className="p-3 md:p-4 bg-muted/50 rounded-md">
            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2">
              <div>
                <p className="text-sm text-muted-foreground mb-1">
                  {isPayment ? t("factory-books.paidFrom") : t("factory-books.receivedIn")}
                </p>
                <p className="font-medium text-base md:text-lg">{sourceEntry.accountName}</p>
                <p
                  className="text-sm font-mono mt-2 text-muted-foreground"
                  data-testid="factory-voucher-source-balance"
                >
                  {tNode("factory-books.currentBalance", {
                    displayCurrentBalance: displayCurrentBalance(sourceBalance),
                  })}
                </p>
              </div>
              <div className="sm:text-end">
                <p className="text-sm text-muted-foreground mb-1">{t("factory-books.totalAmount")}</p>
                <DaybookEntryAmount entry={entry} />
              </div>
            </div>
          </div>
        )}
        {/* Entries table */}
        <div>
          <h3 className="font-semibold mb-3">{uiLabel("entries")}</h3>
          {viewEntries.length === 0 ? (
            <EmptyState title={t("factory-books.noEntriesFound")} className="min-h-0 py-4 sm:py-4" />
          ) : (
            <div className="rounded-md border overflow-x-auto">
              <MobileCardsTable className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40">
                    <th className="text-start px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      {uiLabel("account")}
                    </th>
                    {renderPaymentOrJournalDetails()}
                  </tr>
                </thead>
                <tbody>
                  {displayEntries.map((e, i: number) => (
                    <tr key={e.id ?? i} className="border-b last:border-0">
                      <td className="px-3 py-2">
                        <p className="font-medium">{e.accountName || "—"}</p>
                        {(isPaymentOrReceipt || isJournal) && (
                          <p
                            className="text-xs text-muted-foreground mt-0.5"
                            data-testid={`factory-voucher-current-balance-${e.id}`}
                          >
                            {tNode("factory-books.currentBalance", {
                              displayCurrentBalance: displayCurrentBalance(entryBalances[e.id]),
                            })}
                          </p>
                        )}
                      </td>
                      {isPaymentOrReceipt || isJournal ? (
                        <td className="px-3 py-2 text-end font-mono">
                          {formatSide(e, apiNumber(e.debitAmount) >= apiNumber(e.creditAmount) ? "debit" : "credit")}
                        </td>
                      ) : (
                        <>
                          <td className="px-3 py-2 text-end font-mono">
                            {apiNumber(e.debitAmount) > 0 ? formatSide(e, "debit") : "-"}
                          </td>
                          <td className="px-3 py-2 text-end font-mono">
                            {apiNumber(e.creditAmount) > 0 ? formatSide(e, "credit") : "-"}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-muted/50 font-bold border-t">
                    <td className="px-3 py-2">{uiLabel("total")}</td>
                    {isPaymentOrReceipt || isJournal ? (
                      <td className="px-3 py-2 text-end font-mono">
                        {formatDaybookViewAmount(totalAmount, projection)}
                      </td>
                    ) : (
                      <>
                        <td className="px-3 py-2 text-end font-mono">
                          {formatDaybookViewAmount(totalDebit, projection)}
                        </td>
                        <td className="px-3 py-2 text-end font-mono">
                          {formatDaybookViewAmount(totalCredit, projection)}
                        </td>
                      </>
                    )}
                  </tr>
                </tfoot>
              </MobileCardsTable>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function createRenderPaymentOrJournalDetails({
  isPaymentOrReceipt,
  isJournal,
}: {
  isPaymentOrReceipt: boolean;
  isJournal: boolean;
}) {
  return () =>
    isPaymentOrReceipt || isJournal ? (
      <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
        {uiLabel("amount")}
      </th>
    ) : (
      <>
        <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
          {uiLabel("debit")}
        </th>
        <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
          {uiLabel("credit")}
        </th>
      </>
    );
}
