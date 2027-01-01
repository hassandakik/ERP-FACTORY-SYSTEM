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
import { isStockEntryVoucherType } from "./utils";
import { AccountEntriesTable, type LedgerVoucherEntriesProps } from "./AccountEntriesTable";
import { StockEntriesTable } from "./StockEntriesTable";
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
        {isStockEntry ? <StockEntriesTable {...props} /> : <AccountEntriesTable {...props} />}
        {selectedVoucher.voucherType === "Mixed" && (
          <MixedFooter viewVoucherEntries={viewVoucherEntries} formatAmount={props.formatAmount} user={user} />
        )}
      </div>
    </div>
  );
}
