// Extracted from ./POSDaybookDialogSection.tsx
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/formatNumber";
import { usePOSDaybookState } from "./usePOSDaybookState";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { saleLineDisplayFormatters } from "./posdaybook/saleLineDisplay";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export type PosDaybookDetails = NonNullable<ReturnType<typeof usePOSDaybookState>["voucherDetails"]>;

export function PosDaybookReceiptLines({
  voucherDetails,
  canSeeProfitCost,
}: {
  voucherDetails: PosDaybookDetails;
  canSeeProfitCost: boolean;
}) {
  const { t } = useModuleTranslation(posCatalog);
  const currency = useCurrencyContext();
  const lineDisplay = saleLineDisplayFormatters(voucherDetails, voucherDetails.salesItems ?? [], currency);
  return (
    <div className="table-responsive">
      <Table mobileLayout="cards">
        <TableHeader>
          <TableRow>
            <TableHead>{t("pos.pOSDaybookDialogSection.item")}</TableHead>
            <TableHead className="text-end">{t("pos.pOSDaybookDialogSection.qty")}</TableHead>
            <TableHead className="text-end">{t("pos.pOSDaybookDialogSection.price")}</TableHead>
            <TableHead className="text-end">{t("pos.pOSDaybookDialogSection.total")}</TableHead>
            {canSeeProfitCost && <TableHead className="text-end">{t("pos.pOSDaybookDialogSection.cost")}</TableHead>}
            {canSeeProfitCost && <TableHead className="text-end">{t("pos.pOSDaybookDialogSection.profit")}</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {(voucherDetails.salesItems || []).map((item, index) => (
            <TableRow key={item.id}>
              <TableCell>{item.stockItemName || `Item ${item.stockItemId}`}</TableCell>
              <TableCell className="text-end font-mono">{formatNumber(Number(item.quantity || 0), 0)}</TableCell>
              <TableCell className="text-end font-mono">{lineDisplay.unit(item, index)}</TableCell>
              <TableCell className="text-end font-mono font-semibold">{lineDisplay.total(item, index)}</TableCell>
              {canSeeProfitCost && (
                <TableCell className="text-end font-mono">
                  {currency.formatAmount(Number(item.costPrice || 0))}
                </TableCell>
              )}
              {canSeeProfitCost && (
                <TableCell className="text-end font-mono">{currency.formatAmount(Number(item.profit || 0))}</TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
