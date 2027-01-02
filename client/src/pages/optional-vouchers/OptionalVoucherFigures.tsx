import { Clock, DollarSign, FileText } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { optionalVouchersCatalog } from "@/i18n/catalog/optional-vouchers";
import { getAppDate } from "@/lib/queryClientGetAppDate";
import type { Voucher } from "@/pages/daybook/types";
import { daysBetween } from "@shared/factoryIntelligence/calendar";

/** How many drafts are waiting, what they add up to, and how long the oldest one has waited. */
export function OptionalVoucherFigures({
  vouchers,
  grandTotal,
  formatShortDate,
}: {
  vouchers: Voucher[];
  grandTotal: number;
  formatShortDate: (date: string) => string;
}) {
  const { t } = useModuleTranslation(optionalVouchersCatalog);
  const oldest = vouchers
    .map((voucher) => voucher.voucherDate?.slice(0, 10))
    .filter(Boolean)
    .sort()[0];
  const waiting = oldest ? Math.max(0, daysBetween(oldest, getAppDate())) : null;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <StatCard
        filled
        icon={FileText}
        title={t("optional-vouchers.drafts")}
        value={<span data-testid="text-voucher-count">{vouchers.length}</span>}
      />
      <StatCard
        filled
        tone="success"
        icon={DollarSign}
        title={t("optional-vouchers.grandTotal")}
        value={
          <span data-testid="text-optional-grand-total">
            {formatNumber(grandTotal, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
          </span>
        }
      />
      {waiting !== null && (
        <StatCard
          filled
          tone="warning"
          icon={Clock}
          className="max-sm:col-span-2"
          title={t("optional-vouchers.oldestDraft")}
          value={t("optional-vouchers.daysOld", { count: waiting })}
          hint={formatShortDate(oldest)}
        />
      )}
    </div>
  );
}
