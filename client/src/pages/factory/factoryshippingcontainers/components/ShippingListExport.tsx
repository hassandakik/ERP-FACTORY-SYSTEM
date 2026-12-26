import { formatTrackingDay } from "@/lib/format/dates";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { projectUsdMoneyColumns } from "@/lib/usdReportProjection";
import { RowsExportMenu, type RowsExportColumn } from "@/components/export/RowsExportMenu";

import type { DisplayRow, ShippingColId } from "../types";
import { statusLabel } from "../utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";

const COLUMNS: { id: ShippingColId; column: RowsExportColumn<DisplayRow> }[] = [
  {
    id: "orderDate",
    column: {
      get header() {
        return factoryLoadingText("factory-loading.orderDate");
      },
      value: (r) => formatTrackingDay(r.orderDate),
    },
  },
  {
    id: "invoiceNumber",
    column: {
      get header() {
        return factoryLoadingText("factory-loading.invoice2");
      },
      value: (r) => r.invoiceNumber,
    },
  },
  {
    id: "clientName",
    column: {
      get header() {
        return factoryLoadingText("factory-loading.client");
      },
      value: (r) => r.clientName,
    },
  },
  {
    id: "status",
    column: {
      get header() {
        return factoryLoadingText("factory-loading.status");
      },
      value: (r) => statusLabel(r.status),
    },
  },
  {
    id: "containerNumber",
    column: {
      get header() {
        return factoryLoadingText("factory-loading.container3");
      },
      value: (r) => r.containerNumber,
    },
  },
  {
    id: "destination",
    column: {
      get header() {
        return factoryLoadingText("factory-loading.destination");
      },
      value: (r) => r.destination,
    },
  },
  { id: "eta", column: { header: "ETA", value: (r) => formatTrackingDay(r._trackedEta ?? r.eta) } },
  {
    id: "arrived",
    column: {
      get header() {
        return factoryLoadingText("factory-loading.arrived");
      },
      value: (r) => formatTrackingDay(r.containerArrivedDate),
    },
  },
  {
    id: "finalized",
    column: {
      get header() {
        return factoryLoadingText("factory-loading.finalized");
      },
      value: (r) =>
        r.finalizedDate ? formatTrackingDay(r.finalizedDate) : factoryLoadingText("factory-loading.notFinalized"),
    },
  },
  {
    id: "shippingCo",
    column: {
      get header() {
        return factoryLoadingText("factory-loading.shippingCo");
      },
      value: (r) => r.shippingCompany,
    },
  },
  {
    id: "documents",
    column: {
      get header() {
        return factoryLoadingText("factory-loading.documents2");
      },
      value: (r) => r.documentCount,
      type: "count",
    },
  },
  {
    id: "containerCost",
    column: {
      get header() {
        return factoryLoadingText("factory-loading.containerCostUsd");
      },
      value: (r) => (r.grandTotal ? Number(r.grandTotal) : null),
      type: "money",
      numberFormatOptions: { currencyCode: "USD" },
    },
  },
  {
    id: "ciNumber",
    column: {
      get header() {
        return factoryLoadingText("factory-loading.ciNo");
      },
      value: (r) => r.ciNumber,
    },
  },
  {
    id: "note",
    column: {
      get header() {
        return factoryLoadingText("factory-loading.note");
      },
      value: (r) => r.note,
    },
  },
  {
    id: "anything",
    column: {
      get header() {
        return factoryLoadingText("factory-loading.anything");
      },
      value: (r) => r.anything,
    },
  },
];

interface ShippingListExportProps {
  /** Every row the filters keep (all pages of the active list). */
  rows: readonly DisplayRow[];
  colVis: Record<ShippingColId, boolean>;
  period: { from?: string; to?: string };
}

/** Excel export of the active shipping containers table: filtered rows, visible data columns. */
export function ShippingListExport({ rows, colVis, period }: ShippingListExportProps) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const projection = useUsdReportProjection();
  return (
    <RowsExportMenu
      title={t("factory-loading.shippingContainers")}
      rows={rows}
      columns={projectUsdMoneyColumns(
        COLUMNS.filter(({ id }) => colVis[id]).map(({ column }) => column),
        projection
      )}
      resource="factory.customer_orders"
      period={period}
      className="h-9 rounded-lg text-xs"
      data-testid="button-export-shipping"
    />
  );
}
