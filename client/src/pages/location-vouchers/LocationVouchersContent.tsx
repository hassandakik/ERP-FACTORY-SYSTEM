// Extracted from ./LocationVouchers.tsx
import { ArrowDownToLine, ArrowUpFromLine, Layers } from "lucide-react";
import { useLocationVouchersState } from "./useLocationVouchersState";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { voucherListsCatalog } from "@/i18n/catalog/voucher-lists";

export function LocationVouchersContent({
  calculatedTotals,
  formatAmount,
  posUser,
}: Pick<ReturnType<typeof useLocationVouchersState>, "calculatedTotals" | "formatAmount" | "posUser">) {
  const { t } = useModuleTranslation(voucherListsCatalog);
  return (
    <div className="flex flex-wrap gap-3 items-stretch">
      <div className="flex-1 min-w-[130px] rounded-xl border bg-card p-3 flex flex-col gap-0.5">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium uppercase tracking-wide">
          <ArrowDownToLine className="h-3.5 w-3.5 text-success-soft-foreground" />
          {t("voucher-lists.totalIn")}
        </div>
        <div className="text-lg font-bold font-mono text-success-soft-foreground">
          {calculatedTotals.inwardQty > 0
            ? formatNumber(calculatedTotals.inwardQty, { maximumFractionDigits: 0 })
            : "—"}
        </div>
        {!posUser && calculatedTotals.inwardValue > 0 && (
          <div className="text-xs font-mono text-muted-foreground">{formatAmount(calculatedTotals.inwardValue)}</div>
        )}
      </div>
      <div className="flex-1 min-w-[130px] rounded-xl border bg-card p-3 flex flex-col gap-0.5">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium uppercase tracking-wide">
          <ArrowUpFromLine className="h-3.5 w-3.5 text-destructive-soft-foreground" />
          {t("voucher-lists.totalOut")}
        </div>
        <div className="text-lg font-bold font-mono text-destructive-soft-foreground">
          {calculatedTotals.outwardQty > 0
            ? formatNumber(calculatedTotals.outwardQty, { maximumFractionDigits: 0 })
            : "—"}
        </div>
        {!posUser && calculatedTotals.outwardValue > 0 && (
          <div className="text-xs font-mono text-muted-foreground">{formatAmount(calculatedTotals.outwardValue)}</div>
        )}
      </div>
      <div className="flex-1 min-w-[130px] rounded-xl border bg-primary/5 p-3 flex flex-col gap-0.5">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium uppercase tracking-wide">
          <Layers className="h-3.5 w-3.5 text-primary" />
          {t("voucher-lists.closing")}
        </div>
        <div
          className={`text-lg font-bold font-mono ${calculatedTotals.closingQty < 0 ? "text-destructive-soft-foreground" : "text-foreground"}`}
        >
          {formatNumber(calculatedTotals.closingQty, { maximumFractionDigits: 0 })}
        </div>
        {!posUser && (
          <div className="text-xs font-mono text-muted-foreground">{formatAmount(calculatedTotals.closingValue)}</div>
        )}
      </div>
    </div>
  );
}
