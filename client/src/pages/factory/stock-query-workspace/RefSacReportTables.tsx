import { labelSet } from "@/i18n/labelSet";
import { useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { PaginationBar } from "@/components/PaginationBar";
import { StatusBadge } from "@/components/StatusBadge";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, type DataTableColumn, type DataTableColumnInput } from "@/components/ui/data-table";
import { formatCount, formatQuantity } from "@/lib/formatNumber";
import { ViewUsd } from "@/components/ViewUsd";
import type { RefSacStockReport } from "@shared/factoryRefSacReports";
import type { RefSacSaleRow, RefSacStockRow } from "@shared/factoryRefSacReportMath";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";

const text = (value: string | null | undefined) => (value && value.trim() ? value : null);
const num = (value: number | string) => (Number.isFinite(Number(value)) ? String(Number(value)) : null);

/*
 * The REF SAC report returns every stock row and sale for its server filters
 * (the panel remounts these tables when they change). Rules apply before the
 * 50-row pages; USD columns follow the report's priceVisible gate and are never
 * facets. Report totals and the server Excel export keep the full report.
 */
const refSacStockColumns = defineLoadedTableColumns(
  ["location", "product", "article", "openMasters", "available", "physicalKg", "sold"] as const,
  labelSet(
    {
      location: "factory-stock.location",
      product: "factory-stock.product",
      article: "factory-stock.articleCode2",
      openMasters: "factory-stock.openMasters",
      available: "factory-stock.availableSacks",
      physicalKg: "factory-stock.physicalKg",
      sold: "factory-stock.soldSacks",
    },
    factoryStockText
  ),
  {
    location: "text",
    product: "text",
    article: "text",
    openMasters: "number",
    available: "number",
    physicalKg: "number",
    sold: "number",
  },
  {
    location: (row: RefSacStockRow) => text(row.locationName),
    product: (row: RefSacStockRow) => text(row.productName),
    article: (row: RefSacStockRow) => text(row.articleCode),
    openMasters: (row: RefSacStockRow) => num(row.openMasterCount),
    available: (row: RefSacStockRow) => num(row.availableCount),
    physicalKg: (row: RefSacStockRow) => num(row.physicalKg),
    sold: (row: RefSacStockRow) => num(row.soldCount),
  }
);
const refSacSaleColumns = defineLoadedTableColumns(
  ["sale", "date", "location", "customer", "payment", "sacks", "kg"] as const,
  labelSet(
    {
      sale: "factory-stock.sale",
      date: "factory-stock.date",
      location: "factory-stock.location",
      customer: "factory-stock.customer",
      payment: "factory-stock.payment",
      sacks: "factory-stock.sacks",
      kg: "factory-stock.kg11",
    },
    factoryStockText
  ),
  { sale: "text", date: "date", location: "text", customer: "text", payment: "text", sacks: "number", kg: "number" },
  {
    sale: (row: RefSacSaleRow) => text(row.saleNumber),
    date: (row: RefSacSaleRow) => (/^\d{4}-\d{2}-\d{2}/.test(row.date) ? row.date.slice(0, 10) : null),
    location: (row: RefSacSaleRow) => text(row.locationName),
    customer: (row: RefSacSaleRow) => text(row.customerName),
    payment: (row: RefSacSaleRow) => text(row.paymentType),
    sacks: (row: RefSacSaleRow) => num(row.sackCount),
    kg: (row: RefSacSaleRow) => num(row.kg),
  }
);

const PAGE = 50;

/** A right-aligned figure column. */
function figureColumn<Row>(
  id: string,
  header: string,
  cell: (row: Row) => ReactNode,
  className?: string
): DataTableColumn<Row> {
  return { id, header, cell, className, numeric: true };
}

function stockReportColumns(priceVisible: boolean): DataTableColumnInput<RefSacStockRow>[] {
  return [
    { id: "location", header: factoryStockText("factory-stock.location"), cell: (row) => row.locationName },
    {
      id: "product",
      header: factoryStockText("factory-stock.product"),
      className: "font-medium",
      phone: "title",
      cell: (row) => (
        <>
          {row.productName}
          <span className="block text-xs text-muted-foreground">{row.articleCode}</span>
        </>
      ),
    },
    figureColumn("openMasters", factoryStockText("factory-stock.openMasters"), (row) =>
      formatCount(row.openMasterCount)
    ),
    figureColumn("remainingKg", factoryStockText("factory-stock.remainingMasterKg"), (row) =>
      formatQuantity(row.remainingKg, 3, 3)
    ),
    figureColumn("available", factoryStockText("factory-stock.availableSacks"), (row) =>
      formatCount(row.availableCount)
    ),
    figureColumn("availableKg", factoryStockText("factory-stock.availableSackKg"), (row) =>
      formatQuantity(row.availableKg, 3, 3)
    ),
    figureColumn(
      "physicalKg",
      factoryStockText("factory-stock.physicalKg"),
      (row) => formatQuantity(row.physicalKg, 3, 3),
      "font-semibold"
    ),
    figureColumn("sold", factoryStockText("factory-stock.soldSacks"), (row) => formatCount(row.soldCount)),
    figureColumn("soldKg", factoryStockText("factory-stock.soldKg"), (row) => formatQuantity(row.soldKg, 3, 3)),
    priceVisible &&
      figureColumn("sellingValue", factoryStockText("factory-stock.sellingValue"), (row) => (
        <ViewUsd value={row.availableSellingUsd} />
      )),
  ];
}

function SaleStatusBadge({ row }: { row: RefSacSaleRow }) {
  if (row.status === "VOIDED") {
    return <StatusBadge status="cancelled" label={factoryStockText("factory-stock.reversed")} />;
  }
  if (row.status === "COMPLETED") return <StatusBadge status="completed" />;
  return <StatusBadge status="neutral" label={row.status} />;
}

function ReconciliationBadge({ row }: { row: RefSacSaleRow }) {
  if (row.reconciliation === "review") {
    return <StatusBadge status="error" label={factoryStockText("factory-stock.needsReview")} />;
  }
  if (row.reconciliation === "reversed") {
    return <StatusBadge status="cancelled" label={factoryStockText("factory-stock.reversedCleared")} />;
  }
  if (row.reconciliation === "matched") {
    return <StatusBadge status="verified" label={factoryStockText("factory-stock.matched")} />;
  }
  return null;
}

/** Money columns, only when the report shows prices. */
function salePriceColumns(): DataTableColumn<RefSacSaleRow>[] {
  return [
    figureColumn("revenue", factoryStockText("factory-stock.refSacRevenue"), (row) => (
      <ViewUsd value={row.refSacRevenueUsd} />
    )),
    figureColumn("wholeSale", factoryStockText("factory-stock.wholeSale"), (row) => (
      <ViewUsd value={row.wholeSaleUsd} />
    )),
    figureColumn("allLines", factoryStockText("factory-stock.allSaleLines"), (row) => (
      <ViewUsd value={row.wholeLineTotalUsd} />
    )),
    figureColumn("daybook", factoryStockText("factory-stock.daybook"), (row) => <ViewUsd value={row.daybookUsd} />),
    figureColumn("receipt", factoryStockText("factory-stock.receiptRevenue"), (row) => (
      <>
        <ViewUsd value={row.voucherRevenueUsd} />
        {row.receiptNumber && <span className="block text-xs text-muted-foreground">{row.receiptNumber}</span>}
      </>
    )),
    {
      id: "reconciliation",
      header: factoryStockText("factory-stock.reconciliation"),
      cell: (row) => <ReconciliationBadge row={row} />,
    },
  ];
}

function salesReportColumns(priceVisible: boolean): DataTableColumn<RefSacSaleRow>[] {
  return [
    {
      id: "sale",
      header: factoryStockText("factory-stock.saleDate"),
      className: "font-medium",
      cell: (row) => (
        <>
          {row.saleNumber}
          <span className="block text-xs text-muted-foreground">{row.date}</span>
        </>
      ),
    },
    { id: "location", header: factoryStockText("factory-stock.location"), cell: (row) => row.locationName },
    { id: "customer", header: factoryStockText("factory-stock.customer"), cell: (row) => row.customerName },
    { id: "payment", header: factoryStockText("factory-stock.payment"), cell: (row) => row.paymentType },
    { id: "status", header: factoryStockText("factory-stock.status"), cell: (row) => <SaleStatusBadge row={row} /> },
    figureColumn("sacks", factoryStockText("factory-stock.sacks"), (row) => formatCount(row.sackCount)),
    figureColumn("kg", "KG", (row) => formatQuantity(row.kg, 3, 3)),
    ...(priceVisible ? salePriceColumns() : []),
  ];
}

export function RefSacStockReportTable({ report }: { report: RefSacStockReport }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const [page, setPage] = useState(0);
  const rules = useToolbarColumnRules(
    report.stock,
    refSacStockColumns,
    String(report.companyId),
    "ref-sac-stock",
    t("factory-stock.refSacStockColumn"),
    () => setPage(0)
  );
  const rows = rules.filteredRows;
  const totalPages = Math.ceil(rows.length / PAGE);
  const current = Math.min(page, Math.max(0, totalPages - 1));
  return (
    <div className="space-y-2">
      {rules.controls}
      <DataTable
        scrollLabel={t("factory-stock.independentMasterBaleAnd")}
        columns={stockReportColumns(report.priceVisible)}
        rows={rows.slice(current * PAGE, (current + 1) * PAGE)}
        rowKey={(row) => row.locationId + ":" + row.productId}
        emptyMessage={
          rules.noMatches ? t("factory-stock.noRowsMatchThe") : t("factory-stock.noIndependentStockMatches")
        }
      />
      <PaginationBar
        page={current + 1}
        totalPages={totalPages}
        total={rows.length}
        pageSize={PAGE}
        noun={t("factory-stock.stockRows")}
        onPageChange={(value) => setPage(value - 1)}
      />
    </div>
  );
}

export function RefSacSalesReportTable({ report }: { report: RefSacStockReport }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState("all");
  if (!report.priceVisible && status === "review") {
    setStatus("all");
    setPage(0);
  }
  const byStatus = report.sales.filter(
    (row) => status === "all" || (status === "review" ? row.reconciliation === "review" : row.status === status)
  );
  const rules = useToolbarColumnRules(
    byStatus,
    refSacSaleColumns,
    String(report.companyId),
    "ref-sac-sales",
    t("factory-stock.refSacSalesColumn"),
    () => setPage(0)
  );
  const filtered = rules.filteredRows;
  const totalPages = Math.ceil(filtered.length / PAGE);
  const current = Math.min(page, Math.max(0, totalPages - 1));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">{t("factory-stock.refSacPosSales")}</h4>
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor="ref-sac-sales-status">{t("factory-stock.status")}</Label>
          <Select
            value={status}
            onValueChange={(value) => {
              setStatus(value);
              setPage(0);
            }}
          >
            <SelectTrigger id="ref-sac-sales-status" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("factory-stock.allSales")}</SelectItem>
              <SelectItem value="COMPLETED">{t("factory-stock.completed")}</SelectItem>
              <SelectItem value="VOIDED">{t("factory-stock.reversed")}</SelectItem>
              {report.priceVisible && <SelectItem value="review">{t("factory-stock.needsReview")}</SelectItem>}
            </SelectContent>
          </Select>
        </div>
      </div>
      {rules.controls}
      <DataTable
        scrollLabel={t("factory-stock.refSacPosSale")}
        columns={salesReportColumns(report.priceVisible)}
        rows={filtered.slice(current * PAGE, (current + 1) * PAGE)}
        rowKey={(row) => row.saleId}
        emptyMessage={rules.noMatches ? t("factory-stock.noRowsMatchThe") : t("factory-stock.noRefSacPos")}
      />
      <SalesSection current={current} totalPages={totalPages} filtered={filtered} setPage={setPage} />
    </div>
  );
}

function SalesSection({
  current,
  totalPages,
  filtered,
  setPage,
}: {
  current: number;
  totalPages: number;
  filtered: RefSacSaleRow[];
  setPage: Dispatch<SetStateAction<number>>;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <PaginationBar
      page={current + 1}
      totalPages={totalPages}
      total={filtered.length}
      pageSize={PAGE}
      noun={t("factory-stock.sales")}
      onPageChange={(value) => setPage(value - 1)}
    />
  );
}
