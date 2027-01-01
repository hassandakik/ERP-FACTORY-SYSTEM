import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { usePartnerName } from "@/hooks/usePartnerName";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { SalesReportMessage, salesReportText } from "@/i18n/catalog/sales-report";
import { formatNumber } from "@/lib/format";
import type { SalesReportItem, VoucherGroup } from "../types";
import { formatNumericValue } from "../utils";
import type { SalesReportBySaleViewProps } from "./SalesReportBySaleViewTypes";
import { StockQueryItemName } from "./StockQueryItemName";
import {
  expandColumn,
  profitFigure,
  saleFigureColumns,
  type SaleFigureRow,
  type SaleFigures,
} from "./saleFigureColumns";

type SaleVoucherRow = SaleFigureRow &
  ({ kind: "sale"; voucher: VoucherGroup } | { kind: "item"; item: SalesReportItem });

type FormatAmount = SalesReportBySaleViewProps["formatAmount"];

function voucherFigures(voucher: VoucherGroup, formatAmount: FormatAmount): SaleFigures {
  const perBale = (amount: number) => (voucher.totalQty > 0 ? amount / voucher.totalQty : 0);
  const profit = (amount: number) => profitFigure(formatAmount(Math.abs(amount)), amount);
  return {
    qty: { text: formatNumber(voucher.totalQty) },
    costPrice: { text: "—", className: "text-muted-foreground" },
    pricePerBale: { text: formatAmount(perBale(voucher.totalSales)), className: "text-muted-foreground" },
    costProfitBale: profit(perBale(voucher.costProfit)),
    hassanPrice: { text: "—", className: "text-muted-foreground" },
    hassanProfitBale: profit(perBale(voucher.configuredProfit)),
    hassanProfitTotal: profit(voucher.configuredProfit),
    costProfitTotal: profit(voucher.costProfit),
  };
}

function itemFigures(item: SalesReportItem, formatAmount: FormatAmount): SaleFigures {
  const quantity = parseFloat(item.quantity) || 0;
  const perBale = (amount: number) => (quantity > 0 ? amount / quantity : 0);
  const profit = (amount: number) => profitFigure(formatAmount(Math.abs(amount)), amount);
  const costProfit = parseFloat(item.costProfit) || 0;
  return {
    qty: { text: formatNumericValue(item.quantity) },
    costPrice: { text: formatAmount(item.costPrice) },
    pricePerBale: { text: formatAmount(perBale(parseFloat(String(item.totalSales)) || 0)) },
    costProfitBale: profit(perBale(costProfit)),
    hassanPrice: { text: formatAmount(item.configuredSellingPrice) },
    hassanProfitBale: profit(perBale(item.configuredProfit)),
    hassanProfitTotal: profit(item.configuredProfit),
    costProfitTotal: profit(costProfit),
  };
}

function totalFigures(voucherGroups: VoucherGroup[], formatAmount: FormatAmount): SaleFigures {
  const sum = (read: (voucher: VoucherGroup) => number) =>
    voucherGroups.reduce((total, voucher) => total + read(voucher), 0);
  const configuredProfit = sum((voucher) => voucher.configuredProfit);
  const costProfit = sum((voucher) => voucher.costProfit);
  return {
    qty: { text: formatNumber(sum((voucher) => voucher.totalQty)) },
    hassanProfitTotal: profitFigure(formatAmount(Math.abs(configuredProfit)), configuredProfit),
    costProfitTotal: profitFigure(formatAmount(Math.abs(costProfit)), costProfit),
  };
}

function SalesTotalLabel({ count, plFilter }: { count: number; plFilter: SalesReportBySaleViewProps["plFilter"] }) {
  const only =
    plFilter === "all"
      ? ""
      : salesReportText("sales-report.only", {
          value: salesReportText(plFilter === "gain" ? "sales-report.gaining2" : "sales-report.losing2"),
        });
  return <SalesReportMessage k="sales-report.totalSales3" params={{ count, value: only }} />;
}

/** One line per sale; an open sale lists its items underneath. */
export function SaleVouchersTable({
  voucherGroups,
  expandedVouchers,
  toggleVoucher,
  stockFor,
  stockQueryHref,
  col,
  plFilter,
  formatAmount,
}: Omit<SalesReportBySaleViewProps, "allCompanies"> & { stockFor: (item: SalesReportItem) => string }) {
  const partner = usePartnerName();
  const rows = voucherGroups.flatMap((voucher): SaleVoucherRow[] => [
    { kind: "sale", voucher, padding: "py-2", figures: voucherFigures(voucher, formatAmount) },
    ...(expandedVouchers.has(voucher.voucherId) ? voucher.items : []).map((item): SaleVoucherRow => ({
      kind: "item",
      item,
      padding: "py-1",
      figures: itemFigures(item, formatAmount),
    })),
  ]);
  const columns: DataTableColumn<SaleVoucherRow>[] = [
    expandColumn({
      isOpen: (row) => (row.kind === "sale" ? expandedVouchers.has(row.voucher.voucherId) : undefined),
      className: (row) => (row.kind === "sale" ? "pe-0" : ""),
    }),
    {
      id: "stock",
      header: salesReportText("sales-report.qtyInStock"),
      headerClassName: "whitespace-nowrap",
      align: "end",
      className: (row) => `font-mono ${row.padding}`,
      cell: (row) => (row.kind === "item" ? stockFor(row.item) : ""),
    },
    {
      id: "location",
      header: uiLabel("location"),
      phone: "title",
      className: (row) =>
        row.kind === "sale" ? "py-2 text-sm text-muted-foreground" : "py-1 ps-6 text-muted-foreground",
      cell: (row) =>
        row.kind === "sale" ? (
          row.voucher.locationName
        ) : (
          <StockQueryItemName href={stockQueryHref(row.item)} name={row.item.stockItemName} />
        ),
      footer: <SalesTotalLabel count={voucherGroups.length} plFilter={plFilter} />,
    },
    ...saleFigureColumns<SaleVoucherRow>(col, totalFigures(voucherGroups, formatAmount), {
      qty: uiLabel("qty"),
      costPrice: uiLabel("costPrice"),
      partner,
    }),
  ];
  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey={(row) => (row.kind === "sale" ? `vr-${row.voucher.voucherId}` : row.item.id)}
      rowProps={(row) =>
        row.kind === "sale"
          ? {
              "data-testid": `row-voucher-${row.voucher.voucherId}`,
              className: "bg-muted/30 hover-elevate font-medium",
            }
          : { "data-testid": `row-vitem-${row.item.id}`, className: "text-xs bg-muted/10 cursor-default", tabIndex: -1 }
      }
      onRowClick={(row) => {
        if (row.kind === "sale") toggleVoucher(row.voucher.voucherId);
      }}
      emptyMessage=""
      footerWhenEmpty
      stickyFooter
    />
  );
}
