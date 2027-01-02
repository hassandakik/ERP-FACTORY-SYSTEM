import { FileText, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { voucherListsCatalog } from "@/i18n/catalog/voucher-lists";
import type { LedgerVouchersData } from "./LedgerVouchersHelpers";

/** What the account opened with, what moved in the whole period, and what it closes with. */
export function LedgerVoucherFigures({
  data,
  formatAmount,
}: {
  data: LedgerVouchersData;
  formatAmount: (value: number) => string;
}) {
  const { t } = useModuleTranslation(voucherListsCatalog);
  const side = (balance: number) => {
    if (balance === 0) return undefined;
    return balance > 0 ? t("voucher-lists.credit") : t("voucher-lists.debit");
  };
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" data-testid="ledger-figures">
      <StatCard
        filled
        tone="default"
        icon={FileText}
        title={t("voucher-lists.opening")}
        value={formatAmount(Math.abs(data.openingBalance))}
        hint={side(data.openingBalance)}
      />
      <StatCard
        filled
        tone="success"
        icon={TrendingUp}
        title={t("voucher-lists.debit")}
        value={formatAmount(data.totals.debit)}
        hint={t("voucher-lists.thisPeriod")}
      />
      <StatCard
        filled
        tone="warning"
        icon={TrendingDown}
        title={t("voucher-lists.credit")}
        value={formatAmount(data.totals.credit)}
        hint={t("voucher-lists.thisPeriod")}
      />
      <StatCard
        filled
        icon={Wallet}
        title={t("voucher-lists.closing")}
        value={formatAmount(Math.abs(data.closingBalance))}
        hint={side(data.closingBalance)}
      />
    </div>
  );
}
