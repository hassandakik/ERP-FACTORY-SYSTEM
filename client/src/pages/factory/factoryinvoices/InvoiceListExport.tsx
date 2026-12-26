import { labelSet } from "@/i18n/labelSet";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { projectUsdMoneyColumns } from "@/lib/usdReportProjection";
import { RowsExportMenu, type RowsExportColumn } from "@/components/export/RowsExportMenu";

import {
  invoiceExtrasTotal,
  getFactoryInvoiceDate,
  getOverloadedBales,
  getRemainingBales,
} from "./invoiceCalculations";
import type { InvoiceColumnKey } from "./InvoiceOrderRow";
import type { CustomerOrder } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";

const STATUS_LABELS: Record<string, string> = labelSet(
  {
    DRAFT: "factory-sales.draft",
    LOADING: "factory-sales.loading2",
    PENDING_VERIFICATION: "factory-sales.verified",
    VERIFIED: "factory-sales.verified",
    FINALIZED: "factory-sales.finalized",
    CANCELLED: "factory-sales.cancelled2",
  },
  factorySalesText
);

const positive = (value: string | null | undefined) => {
  const parsed = parseFloat(value || "0");
  return parsed > 0 ? parsed : null;
};

type OrderColumns = RowsExportColumn<CustomerOrder>[];
type ColumnsFor = (formatDate: (date: string) => string) => OrderColumns;

const OPTIONAL_COLUMNS: Record<InvoiceColumnKey, ColumnsFor> = {
  loading: () => [{ header: factorySalesText("factory-sales.loading3"), value: (order) => `#${order.id}` }],
  proforma: () => [{ header: factorySalesText("factory-sales.proforma"), value: (order) => order.proformaName }],
  container: () => [{ header: factorySalesText("factory-sales.container2"), value: (order) => order.containerNumber }],
  bookingInfo: () => [{ header: factorySalesText("factory-sales.bookingInfo"), value: (order) => order.bookingInfo }],
  agent: () => [{ header: factorySalesText("factory-sales.agent"), value: (order) => order.agentName }],
  destination: () => [{ header: factorySalesText("factory-sales.destination2"), value: (order) => order.destination }],
  notes: () => [{ header: factorySalesText("factory-sales.notes"), value: (order) => order.containerNotes }],
  date: (formatDate) => [
    {
      header: factorySalesText("factory-sales.date"),
      value: (order) => {
        const date = getFactoryInvoiceDate(order);
        return date ? formatDate(date) : "-";
      },
    },
  ],
  status: () => [
    { header: factorySalesText("factory-sales.status"), value: (order) => STATUS_LABELS[order.status] ?? order.status },
  ],
  bales: () => [
    { header: factorySalesText("factory-sales.bales2"), value: (order) => order.totalQtyBales, type: "count" },
  ],
  weight: () => [
    {
      header: factorySalesText("factory-sales.weightKg"),
      value: (order) => positive(order.totalWeightKg),
      type: "weight",
    },
  ],
  remaining: () => [
    {
      header: factorySalesText("factory-sales.remaining2"),
      value: (order) => {
        if (parseFloat(order.proformaExpectedBales || "0") <= 0) return null;
        const remaining = getRemainingBales(order);
        if (remaining > 0) return remaining;
        const overloaded = getOverloadedBales(order);
        return overloaded > 0 ? `+${overloaded}` : factorySalesText("factory-sales.done");
      },
    },
  ],
  extras: () => [
    {
      header: factorySalesText("factory-sales.extrasTotalUsd"),
      value: (order) => invoiceExtrasTotal([order]),
      type: "money",
      numberFormatOptions: { currencyCode: "USD" },
    },
    {
      header: factorySalesText("factory-sales.billableTripChargesUsd"),
      value: (order) => positive(order.tripChargesTotal),
      type: "money",
      numberFormatOptions: { currencyCode: "USD" },
    },
    {
      header: factorySalesText("factory-sales.freightUsd"),
      value: (order) => positive(order.freightAmount),
      type: "money",
      numberFormatOptions: { currencyCode: "USD" },
    },
    {
      header: factorySalesText("factory-sales.otherChargesUsd"),
      value: (order) => positive(order.otherChargesTotal),
      type: "money",
      numberFormatOptions: { currencyCode: "USD" },
    },
  ],
  total: () => [
    {
      header: factorySalesText("factory-sales.totalUsd"),
      value: (order) => parseFloat(order.grandTotal || "0"),
      type: "money",
      numberFormatOptions: { currencyCode: "USD" },
    },
  ],
};

const COLUMN_ORDER: InvoiceColumnKey[] = [
  "loading",
  "proforma",
  "container",
  "bookingInfo",
  "agent",
  "destination",
  "notes",
  "date",
  "status",
  "bales",
  "weight",
  "remaining",
  "extras",
  "total",
];

interface InvoiceListExportProps {
  /** Orders in the order the table lists them (customer groups, then their orders). */
  orders: readonly CustomerOrder[];
  isColumnVisible: (key: InvoiceColumnKey) => boolean;
  formatDisplayDate: (date: string) => string;
  period: { from?: string; to?: string };
}

/** Excel export of the Factory Invoices table: the filtered orders and the visible columns. */
export function InvoiceListExport({ orders, isColumnVisible, formatDisplayDate, period }: InvoiceListExportProps) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const projection = useUsdReportProjection();
  const columns: OrderColumns = [
    { header: t("factory-sales.customer"), value: (order) => order.customerName },
    ...COLUMN_ORDER.filter(isColumnVisible).flatMap((key) => OPTIONAL_COLUMNS[key](formatDisplayDate)),
  ];
  return (
    <RowsExportMenu
      title={t("factory-sales.factoryInvoices")}
      rows={orders}
      columns={projectUsdMoneyColumns(columns, projection)}
      resource="factory.customer_orders"
      period={period}
      className="h-9 rounded-lg text-xs"
      data-testid="button-export-invoices"
    />
  );
}
