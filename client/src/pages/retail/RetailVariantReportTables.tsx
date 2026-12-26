import { ErrorText } from "@/components/error-help/ErrorText";
import { DataTable } from "@/components/ui/data-table";
import { CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format/dates";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { money } from "./retailInventoryTypes";
import type { ReportKind, StockRow, SalesRow } from "./RetailVariantReportsParts";
import type { ServerHeaderState } from "@/pages/stock-ledger/ServerHeaderFilterMenu";
import {
  retailSalesReportContract,
  retailSalesReportFields,
  retailSalesReportKinds,
  retailSalesReportLabels,
  retailStockReportContract,
  retailStockReportFields,
  retailStockReportKinds,
  retailStockReportLabels,
} from "@shared/retailVariantReportHeaders";
import { useVariantReportColumnRules } from "./RetailVariantReportColumnRules";

const stockColumns = {
  fields: retailStockReportFields,
  labels: retailStockReportLabels,
  kinds: retailStockReportKinds,
  contract: retailStockReportContract,
};
const salesColumns = {
  fields: retailSalesReportFields,
  labels: retailSalesReportLabels,
  kinds: retailSalesReportKinds,
  contract: retailSalesReportContract,
};

export function VariantReportRows({
  kind,
  headerState,
  isLoading,
  isError,
  stockRows,
  salesRows,
}: {
  kind: ReportKind;
  headerState: ServerHeaderState;
  isLoading: boolean;
  isError: boolean;
  stockRows: StockRow[];
  salesRows: SalesRow[];
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <CardContent>
      {isLoading ? (
        <p className="text-sm text-muted-foreground">{t("retail.retailVariantReports.loadingReport")}</p>
      ) : isError ? (
        <ErrorText role="alert" className="text-sm text-destructive">
          {t("retail.variantReport.loadFailed")}
        </ErrorText>
      ) : !stockRows.length && !salesRows.length && !headerState.query ? (
        <p className="text-sm text-muted-foreground">{t("retail.retailVariantReports.noRowsForTheseFilters")}</p>
      ) : kind === "stock" ? (
        <StockReportTable headerState={headerState} rows={stockRows} />
      ) : (
        <SalesReportTable headerState={headerState} rows={salesRows} />
      )}
    </CardContent>
  );
}

function SalesReportTable({ rows, headerState }: { rows: SalesRow[]; headerState: ServerHeaderState }) {
  const { t } = useModuleTranslation(retailCatalog);
  const rules = useVariantReportColumnRules(salesColumns, headerState, rows.length, "retail-variant-sales");
  return (
    <>
      {rules.controls}
      <DataTable
        data-testid="sales-report"
        minimumWidth="900px"
        columns={[
          { id: "brand", label: t("retail.brand"), header: rules.header("brand"), value: (row) => row.brand },
          { id: "style", label: t("retail.style"), header: rules.header("style"), value: (row) => row.style },
          { id: "color", label: t("retail.color"), header: rules.header("color"), value: (row) => row.color },
          { id: "size", label: t("retail.size"), header: rules.header("size"), value: (row) => row.size },
          {
            id: "barcode",
            label: t("retail.barcode"),
            header: rules.header("barcode"),
            className: "font-mono text-xs",
            value: (row) => row.barcode,
          },
          {
            id: "sold",
            label: t("retail.sold"),
            header: rules.header("sold"),
            numeric: true,
            value: (row) => row.soldQuantity,
          },
          {
            id: "returned",
            label: t("retail.returned"),
            header: rules.header("returned"),
            numeric: true,
            value: (row) => row.returnedQuantity,
          },
          {
            id: "net",
            label: t("retail.net"),
            header: rules.header("net"),
            numeric: true,
            className: "font-semibold",
            value: (row) => row.netQuantity,
          },
          { id: "revenue", header: t("retail.netRevenue"), numeric: true, cell: (row) => money(row.netRevenue) },
          { id: "profit", header: t("retail.profit"), numeric: true, cell: (row) => money(row.profit) },
        ]}
        rows={rows}
        rowKey={(row) => row.variantId}
        emptyMessage={t("retail.noRowsMatchThe")}
      />
    </>
  );
}

function StockReportTable({ rows, headerState }: { rows: StockRow[]; headerState: ServerHeaderState }) {
  const { t } = useModuleTranslation(retailCatalog);
  const rules = useVariantReportColumnRules(stockColumns, headerState, rows.length, "retail-variant-stock");
  return (
    <>
      {rules.controls}
      <DataTable
        data-testid="stock-report"
        minimumWidth="900px"
        columns={[
          { id: "brand", label: t("retail.brand"), header: rules.header("brand"), value: (row) => row.brand },
          { id: "style", label: t("retail.style"), header: rules.header("style"), value: (row) => row.style },
          { id: "color", label: t("retail.color"), header: rules.header("color"), value: (row) => row.color },
          { id: "size", label: t("retail.size"), header: rules.header("size"), value: (row) => row.size },
          {
            id: "barcode",
            label: t("retail.barcode"),
            header: rules.header("barcode"),
            className: "font-mono text-xs",
            value: (row) => row.barcode,
          },
          { id: "sku", label: "SKU", header: rules.header("sku"), className: "text-xs", value: (row) => row.sku },
          {
            id: "quantity",
            label: t("retail.quantity"),
            header: rules.header("quantity"),
            numeric: true,
            className: (row) =>
              cn(
                "font-semibold",
                row.quantity <= 0 && "text-destructive",
                row.quantity > 0 && row.quantity <= row.lowStockThreshold && "text-warning-soft-foreground"
              ),
            value: (row) => row.quantity,
          },
          {
            id: "locations",
            label: t("retail.locations"),
            header: rules.header("locations"),
            className: "text-xs text-muted-foreground",
            value: (row) => row.locations,
          },
          { id: "value", header: t("retail.stockValue"), numeric: true, cell: (row) => money(row.stockValue) },
          {
            id: "lastSale",
            label: t("retail.lastSale"),
            header: rules.header("lastSale"),
            className: "text-xs",
            cell: (row) => (row.lastSaleAt ? formatDate(row.lastSaleAt) : "—"),
          },
        ]}
        rows={rows}
        rowKey={(row) => row.variantId}
        emptyMessage={t("retail.noRowsMatchThe")}
      />
    </>
  );
}
