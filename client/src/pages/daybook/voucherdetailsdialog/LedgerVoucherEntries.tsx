import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
/**
 * Body for every voucher type that is not Purchase/Sales/POS: the cash-account
 * banner for Payment/Receipt, the stock-transfer route bar, the entries table
 * (stock lines, single-amount lines or debit/credit lines) and the totals row.
 *
 * Split out of VoucherDetailsDialog.tsx unchanged — the column sets, the
 * Payment/Receipt row filtering, the multi-currency sub-labels and the Mixed
 * voucher's separate footer all behave exactly as before.
 */
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { isSingleAmountVoucherType, isStockEntryVoucherType } from "./utils";
import { AccountEntryRows, type LedgerVoucherEntriesProps } from "./AccountEntryRows";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog } from "@/i18n/catalog/daybook";

function CashAccountBanner({
  selectedVoucher,
  viewVoucherEntries,
  cashAccountBalance,
  formatAmount,
  resolveEntryName,
}: Pick<
  LedgerVoucherEntriesProps,
  "selectedVoucher" | "viewVoucherEntries" | "cashAccountBalance" | "formatAmount" | "resolveEntryName"
>) {
  const { t } = useModuleTranslation(daybookCatalog);
  const isPayment = selectedVoucher.voucherType === "Payment";
  const counterEntry = isPayment
    ? viewVoucherEntries.find((e) => parseFloat(e.creditAmount || "0") > 0)
    : viewVoucherEntries.find((e) => parseFloat(e.debitAmount || "0") > 0 && (e.ledgerAccountId || e.bankAccountId));
  if (!counterEntry) return null;
  return (
    <div className="flex items-center justify-between rounded-md border bg-muted/30 px-4 py-2.5 text-sm">
      <div>
        <span className="text-xs text-muted-foreground uppercase tracking-wide me-2">
          {isPayment ? t("daybook.paidFrom") : t("daybook.receivedInto")}
        </span>
        <span className="font-medium">{resolveEntryName(counterEntry)}</span>
      </div>
      <div className="text-end">
        <span className="text-xs text-muted-foreground me-1">{t("daybook.balance2")}</span>
        <span className="font-mono font-medium">{formatAmount(cashAccountBalance)}</span>
      </div>
    </div>
  );
}

function StockEntryRows({
  selectedVoucher,
  viewVoucherEntries,
  isPOSUser,
  isStockTransferType,
  transferDetail,
  formatAmount,
}: Pick<
  LedgerVoucherEntriesProps,
  "selectedVoucher" | "viewVoucherEntries" | "isPOSUser" | "isStockTransferType" | "transferDetail" | "formatAmount"
>) {
  const { t, tNode } = useModuleTranslation(daybookCatalog);
  if (viewVoucherEntries.length === 0) {
    return (
      <TableRow key="empty-state">
        <TableCell colSpan={5} className="text-center text-muted-foreground py-8 text-sm">
          {t("daybook.noItemsFoundFor")}
        </TableCell>
      </TableRow>
    );
  }
  return (
    <>
      {viewVoucherEntries.map((entry) => {
        const qty = parseFloat(entry.quantity || "0");
        const rate = entry.rate != null ? parseFloat(entry.rate) : 0;
        const totalAmount = entry.totalAmount != null ? parseFloat(entry.totalAmount) : qty * rate;
        return (
          <TableRow key={entry.id}>
            <TableCell>
              <div className="font-medium">{entry.stockItemName || entry.accountName}</div>
            </TableCell>
            {selectedVoucher.voucherType === "Mixed" && (
              <TableCell>
                <Badge variant={entry.adjustmentType === "Production" ? "default" : "secondary"}>
                  {entry.adjustmentType || (qty > 0 ? t("daybook.production") : t("daybook.consumption"))}
                </Badge>
              </TableCell>
            )}
            {isStockTransferType && (
              <TableCell className="text-sm text-muted-foreground">
                {entry.sourceLocationName || transferDetail?.sourceLocationName || "—"}
              </TableCell>
            )}
            <TableCell className="text-end font-mono">{Math.round(Math.abs(qty)).toLocaleString()}</TableCell>
            {!isPOSUser && (
              <>
                <TableCell className="text-end font-mono">{formatAmount(rate)}</TableCell>
                <TableCell className="text-end font-mono">
                  {formatAmount(totalAmount)}
                  {isStockTransferType && (entry as { extraCost?: string }).extraCost && (
                    <div className="text-xs text-muted-foreground">
                      {tNode("daybook.incl", {
                        extraCost: formatAmount(Number((entry as { extraCost?: string }).extraCost)),
                      })}
                    </div>
                  )}
                </TableCell>
              </>
            )}
          </TableRow>
        );
      })}
    </>
  );
}

function TotalsRow({
  selectedVoucher,
  viewVoucherEntries,
  formatAmount,
  user,
}: Pick<LedgerVoucherEntriesProps, "selectedVoucher" | "viewVoucherEntries" | "formatAmount" | "user">) {
  const isNonMixedStock =
    isStockEntryVoucherType(selectedVoucher.voucherType) && selectedVoucher.voucherType !== "Mixed";
  const quantityTotal = viewVoucherEntries
    .reduce((sum, e) => sum + Math.abs(parseFloat(e.quantity || "0")), 0)
    .toFixed(3)
    .replace(/\.?0+$/, "");

  return (
    <TableRow className="font-bold bg-muted/50">
      {isNonMixedStock ? (
        <>
          <TableCell>{uiLabel("total")}</TableCell>
          <TableCell className="text-end font-mono">{quantityTotal}</TableCell>
          {user && !hasRolePermission(user?.role, "pos.terminal") && (
            <>
              <TableCell></TableCell>
              <TableCell className="text-end font-mono">
                {formatAmount(
                  viewVoucherEntries.reduce((sum, e) => {
                    if (e.totalAmount != null) return sum + Math.abs(parseFloat(e.totalAmount));
                    const qty = Math.abs(parseFloat(e.quantity || "0"));
                    const rate = e.rate != null ? parseFloat(e.rate) : 0;
                    return sum + qty * rate;
                  }, 0)
                )}
              </TableCell>
            </>
          )}
        </>
      ) : isSingleAmountVoucherType(selectedVoucher.voucherType) ? (
        <>
          <TableCell>{uiLabel("total")}</TableCell>
          <TableCell className="text-end font-mono">
            {formatAmount(
              Math.max(
                viewVoucherEntries.reduce((sum, e) => sum + parseFloat(e.debitAmount || "0"), 0),
                viewVoucherEntries.reduce((sum, e) => sum + parseFloat(e.creditAmount || "0"), 0)
              )
            )}
          </TableCell>
        </>
      ) : (
        <>
          <TableCell>{uiLabel("total")}</TableCell>
          <TableCell className="text-end font-mono">
            {formatAmount(viewVoucherEntries.reduce((sum, e) => sum + parseFloat(e.debitAmount || "0"), 0))}
          </TableCell>
          <TableCell className="text-end font-mono">
            {formatAmount(viewVoucherEntries.reduce((sum, e) => sum + parseFloat(e.creditAmount || "0"), 0))}
          </TableCell>
          <TableCell></TableCell>
        </>
      )}
    </TableRow>
  );
}

function MixedFooter({
  viewVoucherEntries,
  formatAmount,
  user,
}: Pick<LedgerVoucherEntriesProps, "viewVoucherEntries" | "formatAmount" | "user">) {
  const { t } = useModuleTranslation(daybookCatalog);
  const prodTotal = viewVoucherEntries
    .filter((e) => e.adjustmentType === "Production" || (e.adjustmentType == null && parseFloat(e.quantity || "0") > 0))
    .reduce((sum, e) => sum + Math.abs(parseFloat(e.totalAmount || "0")), 0);
  const consTotal = viewVoucherEntries
    .filter(
      (e) => e.adjustmentType === "Consumption" || (e.adjustmentType == null && parseFloat(e.quantity || "0") < 0)
    )
    .reduce((sum, e) => sum + Math.abs(parseFloat(e.totalAmount || "0")), 0);
  return (
    <div className="flex items-center justify-between px-4 py-3 border-t font-bold">
      <div className="flex items-center gap-4">
        <span>{uiLabel("total")}</span>
        <span className="font-mono text-sm text-muted-foreground">
          {viewVoucherEntries
            .reduce((sum, e) => sum + Math.abs(parseFloat(e.quantity || "0")), 0)
            .toFixed(3)
            .replace(/\.?0+$/, "")}{" "}
          {t("daybook.units")}
        </span>
      </div>
      {user && !hasRolePermission(user?.role, "pos.terminal") && (
        <span className="font-mono">{formatAmount(prodTotal - consTotal)}</span>
      )}
    </div>
  );
}

/** What moving the goods added to their value. Not shown to till staff. */
function TransferCostsCard({
  viewVoucherEntries,
  isPOSUser,
  isStockTransferType,
  user,
  formatAmount,
}: Pick<
  LedgerVoucherEntriesProps,
  "viewVoucherEntries" | "isPOSUser" | "isStockTransferType" | "user" | "formatAmount"
>) {
  const { t, tNode } = useModuleTranslation(daybookCatalog);
  const costs =
    isStockTransferType && user && !isPOSUser && !hasRolePermission(user.role, "pos.terminal")
      ? (
          viewVoucherEntries?.[0] as
            | {
                transferCosts?: {
                  base: string;
                  extra: string;
                  perBale: string;
                  charges: { description: string; creditor?: string; amountUsd: string }[];
                };
              }
            | undefined
        )?.transferCosts
      : undefined;
  if (!costs) return null;
  return (
    <section className="rounded-md border p-3 text-sm space-y-1">
      <div className="flex justify-between">
        <span>{t("daybook.originalStockValue")}</span>
        <span>{formatAmount(Number(costs.base))}</span>
      </div>
      {costs.charges.map((charge, index) => (
        <div key={index} className="flex justify-between gap-4">
          <span>
            {charge.description}
            {charge.creditor && <span className="text-muted-foreground"> · {charge.creditor}</span>}
          </span>
          <span>+{formatAmount(Number(charge.amountUsd))}</span>
        </div>
      ))}
      <div className="flex justify-between font-semibold border-t pt-1">
        <span>{tNode("daybook.addedToStockIn", { perBale: formatAmount(Number(costs.perBale)) })}</span>
        <span>+{formatAmount(Number(costs.extra))}</span>
      </div>
      <p className="text-muted-foreground">{t("daybook.itemRatesAndTotals")}</p>
    </section>
  );
}

function EntriesHeader({
  selectedVoucher: { voucherType },
  isStockTransferType,
  user,
}: Pick<LedgerVoucherEntriesProps, "selectedVoucher" | "isStockTransferType" | "user">) {
  const { t } = useModuleTranslation(daybookCatalog);
  return (
    <TableHeader className="sticky top-0 z-30 bg-background">
      <TableRow>
        {isStockEntryVoucherType(voucherType) ? (
          <>
            <TableHead>{uiLabel("itemName")}</TableHead>
            {voucherType === "Mixed" && <TableHead>{uiLabel("type")}</TableHead>}
            {isStockTransferType && <TableHead>{t("daybook.sourceLocation")}</TableHead>}
            <TableHead className="text-end">{uiLabel("qty")}</TableHead>
            {user && !hasRolePermission(user?.role, "pos.terminal") && (
              <>
                <TableHead className="text-end">{uiLabel("amount")}</TableHead>
                <TableHead className="text-end">{t("daybook.totalAmount")}</TableHead>
              </>
            )}
          </>
        ) : isSingleAmountVoucherType(voucherType) ? (
          <>
            <TableHead>{uiLabel("account")}</TableHead>
            <TableHead className="text-end">{uiLabel("amount")}</TableHead>
          </>
        ) : (
          <>
            <TableHead>{uiLabel("account")}</TableHead>
            <TableHead className="text-end">{uiLabel("debit")}</TableHead>
            <TableHead className="text-end">{uiLabel("credit")}</TableHead>
            <TableHead>{t("daybook.narration")}</TableHead>
          </>
        )}
      </TableRow>
    </TableHeader>
  );
}

export function LedgerVoucherEntries(props: LedgerVoucherEntriesProps) {
  const { selectedVoucher, viewVoucherEntries, isPOSUser, isStockTransferType, transferDetail, user } = props;
  const isStockEntry = isStockEntryVoucherType(selectedVoucher.voucherType);

  return (
    <div className="space-y-3">
      {(selectedVoucher.voucherType === "Payment" || selectedVoucher.voucherType === "Receipt") && !isPOSUser && (
        <CashAccountBanner {...props} />
      )}
      {/* ── Stock Transfer route bar ── */}
      {isStockTransferType && transferDetail && (
        <div className="flex items-center gap-2 mb-2 px-1 text-sm text-muted-foreground">
          <MapPin className="h-3.5 w-3.5 shrink-0" />
          <span className="font-medium text-foreground">{transferDetail.sourceLocationName || "—"}</span>
          <span>→</span>
          <span className="font-medium text-foreground">{transferDetail.destinationLocationName || "—"}</span>
        </div>
      )}
      <TransferCostsCard {...props} />
      <div className="border rounded-md">
        <Table mobileLayout="cards" data-mobile-card-density="compact">
          <EntriesHeader {...props} />
          <TableBody>
            {isStockEntry ? <StockEntryRows {...props} /> : <AccountEntryRows {...props} />}
            {selectedVoucher.voucherType !== "Mixed" && <TotalsRow {...props} />}
          </TableBody>
        </Table>
        {selectedVoucher.voucherType === "Mixed" && (
          <MixedFooter viewVoucherEntries={viewVoucherEntries} formatAmount={props.formatAmount} user={user} />
        )}
      </div>
    </div>
  );
}
