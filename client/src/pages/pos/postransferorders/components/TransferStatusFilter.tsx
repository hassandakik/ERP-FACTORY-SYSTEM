// Extracted from ../../PosTransferOrders.tsx: the labelled applied/pending filter.
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export type TransferStatusFilterValue = "all" | "pending" | "applied";

export function TransferStatusFilter({
  value,
  onChange,
}: {
  value: TransferStatusFilterValue;
  onChange: (value: TransferStatusFilterValue) => void;
}) {
  const { t } = useModuleTranslation(posCatalog);

  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor="pos-transfer-status-filter" className="text-xs font-medium text-muted-foreground">
        {t("pos.transferStatusFilter.status")}
      </label>
      <Select value={value} onValueChange={(next) => onChange(next as TransferStatusFilterValue)}>
        <SelectTrigger
          id="pos-transfer-status-filter"
          className="pos-orders-control min-h-11 w-full lg:min-h-10"
          data-testid="select-status-filter"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t("pos.transferStatusFilter.all")}</SelectItem>
          <SelectItem value="pending">{t("pos.transferStatusFilter.pending")}</SelectItem>
          <SelectItem value="applied">{t("pos.transferStatusFilter.applied")}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}
