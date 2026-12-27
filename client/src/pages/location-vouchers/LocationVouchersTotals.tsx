import { formatCount } from "@/lib/format";
// Extracted from ./LocationVouchers.tsx to keep that module under the source-size cap.
import { ArrowDownToLine, ArrowUpFromLine, Layers } from "lucide-react";
import { useLocationVouchersState } from "./useLocationVouchersState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { voucherListsCatalog } from "@/i18n/catalog/voucher-lists";

export function LocationVouchersSection({
  calculatedTotals,
  formatAmount,
  posUser,
}: Pick<ReturnType<typeof useLocationVouchersState>, "calculatedTotals" | "formatAmount" | "posUser">) {
  const { t } = useModuleTranslation(voucherListsCatalog);
  return (
    <tr className="bg-muted font-bold border-t-2">
      <td colSpan={3} className="px-4 py-2.5 border-e text-sm">
        {t("voucher-lists.totals")}
      </td>
      <td className="text-end px-2 py-2.5 tabular-nums border-e text-success-soft-foreground">
        {formatCount(calculatedTotals.inwardQty, { zero: "" })}
      </td>
      {!posUser && (
        <td className="text-end px-2 py-2.5 tabular-nums text-muted-foreground">
          {formatAmount(calculatedTotals.inwardRate)}
        </td>
      )}
      {!posUser && (
        <td className="text-end px-2 py-2.5 tabular-nums border-e text-muted-foreground">
          {formatAmount(calculatedTotals.inwardValue)}
        </td>
      )}
      <td className="text-end px-2 py-2.5 tabular-nums border-e text-destructive-soft-foreground">
        {formatCount(calculatedTotals.outwardQty, { zero: "" })}
      </td>
      {!posUser && (
        <td className="text-end px-2 py-2.5 tabular-nums text-muted-foreground">
          {formatAmount(calculatedTotals.outwardRate)}
        </td>
      )}
      {!posUser && (
        <td className="text-end px-2 py-2.5 tabular-nums border-e text-muted-foreground">
          {formatAmount(calculatedTotals.outwardValue)}
        </td>
      )}
      <td className="text-end px-2 py-2.5 tabular-nums text-foreground">
        {formatCount(calculatedTotals.closingQty, { zero: "" })}
      </td>
      {!posUser && (
        <td className="text-end px-2 py-2.5 tabular-nums text-muted-foreground">
          {formatAmount(calculatedTotals.closingRate)}
        </td>
      )}
      {!posUser && (
        <td className="text-end px-2 py-2.5 tabular-nums text-primary">
          {formatAmount(calculatedTotals.closingValue)}
        </td>
      )}
    </tr>
  );
}

export function LocationVouchersTotalsRow({ posUser }: Pick<ReturnType<typeof useLocationVouchersState>, "posUser">) {
  const { t } = useModuleTranslation(voucherListsCatalog);
  return (
    <thead className="sticky top-0 z-30">
      <LocationVouchersHeadRow posUser={posUser} />
      <tr className="border-b text-xs">
        <th className="text-end px-2 py-1.5 font-medium border-e bg-success-soft text-success-soft-foreground w-[55px]">
          {t("voucher-lists.qty")}
        </th>
        {!posUser && (
          <th className="text-end px-2 py-1.5 font-medium bg-success-soft text-success-soft-foreground w-[60px]">
            {t("voucher-lists.rate")}
          </th>
        )}
        {!posUser && (
          <th className="text-end px-2 py-1.5 border-e font-medium bg-success-soft text-success-soft-foreground w-[75px]">
            {t("voucher-lists.value")}
          </th>
        )}
        <th className="text-end px-2 py-1.5 font-medium border-e bg-destructive-soft text-destructive-soft-foreground w-[55px]">
          {t("voucher-lists.qty")}
        </th>
        {!posUser && (
          <th className="text-end px-2 py-1.5 font-medium bg-destructive-soft text-destructive-soft-foreground w-[60px]">
            {t("voucher-lists.rate")}
          </th>
        )}
        {!posUser && (
          <th className="text-end px-2 py-1.5 border-e font-medium bg-destructive-soft text-destructive-soft-foreground w-[75px]">
            {t("voucher-lists.value")}
          </th>
        )}
        <th className="text-end px-2 py-1.5 font-medium bg-primary/5 text-primary w-[55px]">
          {t("voucher-lists.qty")}
        </th>
        {!posUser && (
          <th className="text-end px-2 py-1.5 font-medium bg-primary/5 text-primary w-[60px]">
            {t("voucher-lists.rate")}
          </th>
        )}
        {!posUser && (
          <th className="text-end px-2 py-1.5 font-medium bg-primary/5 text-primary w-[75px]">
            {t("voucher-lists.value")}
          </th>
        )}
      </tr>
    </thead>
  );
}

function LocationVouchersHeadRow({ posUser }: { posUser: unknown }) {
  const { t } = useModuleTranslation(voucherListsCatalog);
  return (
    <tr className="bg-muted border-b">
      <th rowSpan={2} className="text-start align-bottom px-4 py-2 border-e bg-muted font-medium w-[100px]">
        {t("voucher-lists.date")}
      </th>
      <th rowSpan={2} className="text-start align-bottom px-4 py-2 border-e bg-muted font-medium">
        {t("voucher-lists.particulars")}
      </th>
      <th rowSpan={2} className="text-start align-bottom px-4 py-2 border-e bg-muted font-medium w-[110px]">
        {t("voucher-lists.vchType")}
      </th>
      <th
        colSpan={posUser ? 1 : 3}
        className="text-center px-3 py-1.5 border-e font-semibold text-success-soft-foreground bg-success-soft border-t-2 border-t-success"
      >
        <span className="flex items-center justify-center gap-1">
          <ArrowDownToLine className="h-3.5 w-3.5" />
          {t("voucher-lists.inwards")}
        </span>
      </th>
      <th
        colSpan={posUser ? 1 : 3}
        className="text-center px-3 py-1.5 border-e font-semibold text-destructive-soft-foreground bg-destructive-soft border-t-2 border-t-destructive"
      >
        <span className="flex items-center justify-center gap-1">
          <ArrowUpFromLine className="h-3.5 w-3.5" />
          {t("voucher-lists.outwards")}
        </span>
      </th>
      <th
        colSpan={posUser ? 1 : 3}
        className="text-center px-3 py-1.5 font-semibold text-primary bg-primary/5 border-t-2 border-t-primary"
      >
        <span className="flex items-center justify-center gap-1">
          <Layers className="h-3.5 w-3.5" />
          {t("voucher-lists.closing")}
        </span>
      </th>
    </tr>
  );
}
