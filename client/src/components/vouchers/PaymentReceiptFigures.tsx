import { Check, DollarSign, Wallet } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";
import type { PaymentReceiptTabModel } from "./PaymentReceiptTabModel";
import type { PaymentReceiptTabValues } from "./paymentReceiptTabValues";

/** The voucher's main figures, above its form: its total, its account and what the account holds afterwards. */
export function PaymentReceiptFigures({ m, tab }: { m: PaymentReceiptTabModel; tab: PaymentReceiptTabValues }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const { formatAmount } = useCurrencyContext();
  const { total, paymentAccountId, paymentAccountName, accountBalance } = tab;
  // A currency wallet and a voucher split over months show their own balances in the form.
  const ownBalance = paymentAccountId > 0 && !m.isFxPayment;
  const balanceAfter = ownBalance && !tab.splitEnabled && Number.isFinite(m.projected);
  const lines = `${m.validEntryCount} ${m.validEntryCount === 1 ? t("vouchers.line") : t("vouchers.linesLabel")}`;
  return (
    <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
      <StatCard
        filled
        compact
        icon={DollarSign}
        title={m.isPayment ? t("vouchers.paymentTotal") : t("vouchers.receiptTotal")}
        value={<span data-testid="text-hero-total">{total > 0 ? m.money.format(total) : "—"}</span>}
        hint={lines}
        data-testid="card-voucher-total"
      />
      <StatCard
        filled
        compact
        tone="info"
        icon={Wallet}
        title={m.isPayment ? t("vouchers.paidFrom") : t("vouchers.receivedInto")}
        value={paymentAccountId > 0 ? paymentAccountName : "—"}
        hint={ownBalance ? t("vouchers.balanceNow", { balance: formatAmount(accountBalance) }) : undefined}
        data-testid="card-voucher-account"
      />
      <StatCard
        filled
        compact
        tone="success"
        icon={Check}
        title={t("vouchers.balanceAfter")}
        value={balanceAfter ? formatAmount(m.projected) : "—"}
        className="max-sm:col-span-2"
        data-testid="card-voucher-balance-after"
      />
    </div>
  );
}
