import { labelSet } from "@/i18n/labelSet";
import { useState } from "react";
import { useClientTablePagination } from "@/hooks/use-client-table-pagination";
import { PaginationBar } from "@/components/PaginationBar";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable } from "@/components/ui/data-table";
import type { RefSacStockReport } from "@shared/factoryRefSacReports";
import type { RefSacSaleRow, RefSacStockRow } from "@shared/factoryRefSacReportMath";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";
import { stockReportColumns, salesReportColumns } from "./refSacReportColumns";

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

export function RefSacStockReportTable({ report }: { report: RefSacStockReport }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const rules = useToolbarColumnRules(
    report.stock,
    refSacStockColumns,
    String(report.companyId),
    "ref-sac-stock",
    t("factory-stock.refSacStockColumn"),
    () => paging.resetPage()
  );
  const rows = rules.filteredRows;
  const paging = useClientTablePagination(rows.length, PAGE);
  return (
    <div className="space-y-2">
      {rules.controls}
      <DataTable
        scrollLabel={t("factory-stock.independentMasterBaleAnd")}
        columns={stockReportColumns(report.priceVisible)}
        rows={paging.paginate(rows)}
        totalRows={rows}
        rowKey={(row) => row.locationId + ":" + row.productId}
        emptyMessage={
          rules.noMatches ? t("factory-stock.noRowsMatchThe") : t("factory-stock.noIndependentStockMatches")
        }
      />
      <PaginationBar
        page={paging.page}
        totalPages={paging.totalPages}
        total={rows.length}
        pageSize={PAGE}
        noun={t("factory-stock.stockRows")}
        onPageChange={paging.setPage}
      />
    </div>
  );
}

export function RefSacSalesReportTable({ report }: { report: RefSacStockReport }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const [status, setStatus] = useState("all");
  const byStatus = report.sales.filter(
    (row) => status === "all" || (status === "review" ? row.reconciliation === "review" : row.status === status)
  );
  const rules = useToolbarColumnRules(
    byStatus,
    refSacSaleColumns,
    String(report.companyId),
    "ref-sac-sales",
    t("factory-stock.refSacSalesColumn"),
    () => paging.resetPage()
  );
  const filtered = rules.filteredRows;
  const paging = useClientTablePagination(filtered.length, PAGE);
  if (!report.priceVisible && status === "review") {
    setStatus("all");
    paging.resetPage();
  }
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
              paging.resetPage();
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
        rows={paging.paginate(filtered)}
        totalRows={filtered}
        rowKey={(row) => row.saleId}
        emptyMessage={rules.noMatches ? t("factory-stock.noRowsMatchThe") : t("factory-stock.noRefSacPos")}
      />
      <PaginationBar
        page={paging.page}
        totalPages={paging.totalPages}
        total={filtered.length}
        pageSize={PAGE}
        noun={t("factory-stock.sales")}
        onPageChange={paging.setPage}
      />
    </div>
  );
}
