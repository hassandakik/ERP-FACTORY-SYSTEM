/**
 * Sales / POS voucher body: payment account card, keyboard hint, the profit
 * filtered item table and its totals footer.
 *
 * Split out of VoucherDetailsDialog.tsx unchanged. Cost, price, profit and the
 * Hassan's columns stay behind the same non-POS-user gate, and the totals are
 * still computed over the *filtered* rows, matching the original.
 */
import { usePartnerName } from "@/hooks/usePartnerName";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ViewVoucherEntry } from ".././types";
import { formatNumber } from "@/lib/format/numbers";
import { salesLines } from "./utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog, DaybookMessage } from "@/i18n/catalog/daybook";

type ProfitFilter = "all" | "gain" | "loss" | "even";

function profitColor(profit: number): string {
  if (profit > 0.01) return "text-success-soft-foreground";
  if (profit < -0.01) return "text-destructive";
  return "text-muted-foreground";
}

export function SalesVoucherEntries({
  viewVoucherEntries,
  viewProfitFilter,
  isPOSUser,
  cashAccountBalance,
  entryBalances,
  selectedDialogRow,
  setSelectedDialogRow,
  formatAmount,
}: {
  viewVoucherEntries: ViewVoucherEntry[];
  viewProfitFilter: ProfitFilter;
  isPOSUser: boolean;
  cashAccountBalance: string;
  entryBalances: Record<number, string>;
  selectedDialogRow: number | null;
  setSelectedDialogRow: (n: number | null) => void;
  formatAmount: (amt: number | string | null | undefined) => string;
}) {
  const { t } = useModuleTranslation(daybookCatalog);
  const partner = usePartnerName();
  const salesItems = salesLines(viewVoucherEntries);
  const ledgerEntries = viewVoucherEntries.filter((e) => !e.isStockItem && !e.stockItemId);
  const filteredItems = salesLines(viewVoucherEntries, viewProfitFilter);
  const paymentEntry = ledgerEntries.find((e) => parseFloat(e.debitAmount || "0") > 0) || ledgerEntries[0];
  const hasHassans = !isPOSUser && salesItems.some((e) => e.hassansPrice != null || e.hassansProfit != null);
  const totalQty = filteredItems.reduce((s, e) => s + parseFloat(e.quantity || "0"), 0);
  const totalAmt = filteredItems.reduce((s, e) => s + parseFloat(e.totalAmount || e.totalSales || "0"), 0);
  const totalCost = filteredItems.reduce(
    (s, e) => s + parseFloat(e.costPrice || "0") * parseFloat(e.quantity || "0"),
    0
  );
  const totalProfit = filteredItems.reduce((s, e) => s + parseFloat(e.profit || "0"), 0);
  const totalHassansPrice = filteredItems.reduce(
    (s, e) => s + parseFloat(e.hassansPrice || "0") * parseFloat(e.quantity || "0"),
    0
  );
  const totalHassansProfit = filteredItems.reduce((s, e) => s + parseFloat(e.hassansProfit || "0"), 0);
  const totalHassansPercentage = totalHassansPrice > 0 ? (totalHassansProfit / totalHassansPrice) * 100 : 0;
  const renderTableHead = () => (
    <TableRow>
      <TableHead>{t("daybook.itemName")}</TableHead>
      <TableHead className="text-end">{t("daybook.qty")}</TableHead>
      {!isPOSUser && <TableHead className="text-end">{t("daybook.price")}</TableHead>}
      {!isPOSUser && <TableHead className="text-end">{t("daybook.cost")}</TableHead>}
      {!isPOSUser && <TableHead className="text-end">{t("daybook.total")}</TableHead>}
      {!isPOSUser && <TableHead className="text-end">{t("daybook.profit")}</TableHead>}
      {hasHassans && <TableHead className="text-end">{t("daybook.hassansPrice", partner)}</TableHead>}
      {hasHassans && <TableHead className="text-end">{t("daybook.hassansProfit", partner)}</TableHead>}
      {hasHassans && <TableHead className="text-end">{t("daybook.hassans", partner)}</TableHead>}
    </TableRow>
  );
  return (
    <div>
      {/* Payment account card */}
      {renderPaymentEntry(paymentEntry, isPOSUser, cashAccountBalance, entryBalances)}
      {/* Keyboard hint */}
      {!isPOSUser && (
        <p className="text-xs text-muted-foreground text-end px-4 py-1.5 border-b">{t("daybook.hoverUseSelectAlt")}</p>
      )}
      {/* Items table */}
      <Table mobileLayout="cards">
        <TableHeader className="sticky top-0 z-30 bg-background">{renderTableHead()}</TableHeader>
        <TableBody>
          {filteredItems.length === 0 && (
            <TableRow>
              <TableCell colSpan={hasHassans ? 9 : 6} className="text-center text-muted-foreground py-8 text-sm">
                {t("daybook.noItemsFoundVoucher")}
              </TableCell>
            </TableRow>
          )}
          {filteredItems.map((entry, idx) => {
            const isSelected = selectedDialogRow === idx;
            const resolveEntryProfit = () => entry.profit || "0";
            const profit = parseFloat(resolveEntryProfit());
            const pColor = profitColor(profit);
            const costPerUnit = entry.costPrice != null ? parseFloat(entry.costPrice) : null;
            const renderTableCell = () =>
              !isPOSUser && (
                <TableCell className="text-end font-mono">
                  {entry.rate != null ? formatAmount(entry.rate) : "-"}
                </TableCell>
              );
            return (
              <TableRow
                key={entry.id}
                data-dialog-row={idx}
                className={isSelected ? "bg-accent/40" : ""}
                onClick={() => setSelectedDialogRow(idx)}
              >
                <TableCell className="font-medium">{entry.stockItemName || entry.accountName}</TableCell>
                <TableCell className="text-end font-mono">{parseFloat(entry.quantity || "0")}</TableCell>
                {renderTableCell()}
                {!isPOSUser && (
                  <TableCell className="text-end font-mono text-muted-foreground">
                    {costPerUnit != null ? formatAmount(costPerUnit) : "-"}
                  </TableCell>
                )}
                {!isPOSUser && (
                  <TableCell className="text-end font-mono">
                    {formatAmount(entry.totalAmount || entry.totalSales)}
                  </TableCell>
                )}
                {!isPOSUser && (
                  <TableCell className={`text-end font-mono font-semibold ${pColor}`}>{formatAmount(profit)}</TableCell>
                )}
                {hasHassans && (
                  <TableCell className="text-end font-mono text-muted-foreground">
                    {entry.hassansPrice != null ? formatAmount(entry.hassansPrice) : "-"}
                  </TableCell>
                )}
                {hasHassans && (
                  <TableCell className="text-end font-mono text-muted-foreground">
                    {entry.hassansProfit != null ? formatAmount(entry.hassansProfit) : "-"}
                  </TableCell>
                )}
                {hasHassans && (
                  <TableCell className="text-end font-mono text-muted-foreground">
                    {entry.hassansPercentage != null ? `${parseFloat(entry.hassansPercentage).toFixed(1)}%` : "-"}
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
        {!isPOSUser && filteredItems.length > 0 && (
          <TableFooter>
            <TableRow className="bg-muted/20 hover:bg-muted/20 font-semibold">
              <TableCell>{t("daybook.total")}</TableCell>
              <TableCell className="text-end font-mono text-muted-foreground">{totalQty}</TableCell>
              <TableCell aria-label={t("daybook.noPriceTotal")} />
              <TableCell className="text-end font-mono text-muted-foreground">{formatAmount(totalCost)}</TableCell>
              <TableCell className="text-end font-mono">{formatAmount(totalAmt)}</TableCell>
              <TableCell className={`text-end font-mono ${profitColor(totalProfit)}`}>
                {formatAmount(totalProfit)}
              </TableCell>
              {hasHassans && (
                <>
                  <TableCell className="text-end font-mono text-muted-foreground">
                    {formatAmount(totalHassansPrice)}
                  </TableCell>
                  <TableCell className={`text-end font-mono ${profitColor(totalHassansProfit)}`}>
                    {formatAmount(totalHassansProfit)}
                  </TableCell>
                  <TableCell className="text-end font-mono text-muted-foreground">
                    {totalHassansPercentage.toFixed(1)}%
                  </TableCell>
                </>
              )}
            </TableRow>
          </TableFooter>
        )}
      </Table>
    </div>
  );
}

function renderPaymentEntry(
  paymentEntry: ViewVoucherEntry,
  isPOSUser: boolean,
  cashAccountBalance: string,
  entryBalances: Record<number, string>
) {
  return (
    paymentEntry && (
      <div className="flex items-center justify-between px-4 py-3 border-b bg-muted/20">
        <p className="font-semibold text-sm">{paymentEntry.accountName}</p>
        {!isPOSUser && (
          <div className="text-sm text-end">
            <span className="text-xs text-muted-foreground me-1">
              <DaybookMessage k="daybook.balanceNote" />
            </span>
            <span className="font-mono font-semibold">
              ${" "}
              {formatNumber(parseFloat(cashAccountBalance || entryBalances[paymentEntry.id] || "0"), {
                minimumFractionDigits: 0,
                maximumFractionDigits: 0,
              })}
            </span>
          </div>
        )}
      </div>
    )
  );
}
