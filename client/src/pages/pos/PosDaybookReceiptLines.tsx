// Extracted from ./POSDaybookDialogSection.tsx
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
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
  type Item = NonNullable<PosDaybookDetails["salesItems"]>[number];
  const columns: DataTableColumn<Item>[] = [
    {
      id: "item",
      header: t("pos.pOSDaybookDialogSection.item"),
      cell: (item) => item.stockItemName || t("pos.item3", { stockItemId: item.stockItemId }),
    },
    {
      id: "qty",
      header: t("pos.pOSDaybookDialogSection.qty"),
      numeric: true,
      className: "font-mono",
      cell: (item) => formatNumber(Number(item.quantity || 0), 0),
    },
    {
      id: "price",
      header: t("pos.pOSDaybookDialogSection.price"),
      numeric: true,
      className: "font-mono",
      cell: (item, index) => lineDisplay.unit(item, index),
    },
    {
      id: "total",
      header: t("pos.pOSDaybookDialogSection.total"),
      numeric: true,
      className: "font-mono font-semibold",
      cell: (item, index) => lineDisplay.total(item, index),
    },
  ];
  if (canSeeProfitCost)
    columns.push(
      {
        id: "cost",
        header: t("pos.pOSDaybookDialogSection.cost"),
        numeric: true,
        className: "font-mono",
        cell: (item) => currency.formatAmount(Number(item.costPrice || 0)),
      },
      {
        id: "profit",
        header: t("pos.pOSDaybookDialogSection.profit"),
        numeric: true,
        className: "font-mono",
        cell: (item) => currency.formatAmount(Number(item.profit || 0)),
      }
    );
  return (
    <DataTable
      rows={voucherDetails.salesItems ?? []}
      rowKey={(item) => item.id}
      columns={columns}
      emptyMessage={null}
    />
  );
}
