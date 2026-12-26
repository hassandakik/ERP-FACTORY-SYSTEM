import { labelSet } from "@/i18n/labelSet";
import { useState, type Dispatch, type SetStateAction } from "react";
import { PaginationBar } from "@/components/PaginationBar";
import { StatusBadge } from "@/components/StatusBadge";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCount, formatQuantity } from "@/lib/formatNumber";
import { ViewUsd, ViewUsdCell } from "@/components/ViewUsd";
import type { RefSacStockReport } from "@shared/factoryRefSacReports";
import type { RefSacSaleRow, RefSacStockRow } from "@shared/factoryRefSacReportMath";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText, FactoryStockMessage } from "@/i18n/catalog/factory-stock";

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
  const numericHeadings = [
    factoryStockText("factory-stock.openMasters"),
    factoryStockText("factory-stock.remainingMasterKg"),
    factoryStockText("factory-stock.availableSacks"),
    factoryStockText("factory-stock.availableSackKg"),
    factoryStockText("factory-stock.physicalKg"),
    factoryStockText("factory-stock.soldSacks"),
    factoryStockText("factory-stock.soldKg"),
    ...(report.priceVisible ? [factoryStockText("factory-stock.sellingValue")] : []),
  ];
  return (
    <div className="space-y-2">
      {rules.controls}
      <Table mobileLayout="cards" scrollLabel={t("factory-stock.independentMasterBaleAnd")}>
        <TableHeader>
          <TableRow>
            <TableHead>{t("factory-stock.location")}</TableHead>
            <TableHead>{t("factory-stock.product")}</TableHead>
            {numericHeadings.map((heading) => (
              <TableHead key={heading} className="text-end">
                {heading}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.slice(current * PAGE, (current + 1) * PAGE).map((row) => (
            <TableRow key={row.locationId + ":" + row.productId}>
              <TableCell>{row.locationName}</TableCell>
              <TableCell className="font-medium">
                {row.productName}
                <span className="block text-xs text-muted-foreground">{row.articleCode}</span>
              </TableCell>
              <TableCell className="text-end tabular-nums">{formatCount(row.openMasterCount)}</TableCell>
              <TableCell className="text-end tabular-nums">{formatQuantity(row.remainingKg, 3, 3)}</TableCell>
              <TableCell className="text-end tabular-nums">{formatCount(row.availableCount)}</TableCell>
              <TableCell className="text-end tabular-nums">{formatQuantity(row.availableKg, 3, 3)}</TableCell>
              <TableCell className="text-end tabular-nums font-semibold">
                {formatQuantity(row.physicalKg, 3, 3)}
              </TableCell>
              <TableCell className="text-end tabular-nums">{formatCount(row.soldCount)}</TableCell>
              <TableCell className="text-end tabular-nums">{formatQuantity(row.soldKg, 3, 3)}</TableCell>
              {report.priceVisible && <ViewUsdCell className="text-end tabular-nums" value={row.availableSellingUsd} />}
            </TableRow>
          ))}
          {!rows.length && (
            <TableRow>
              <TableCell colSpan={2 + numericHeadings.length} className="py-6 text-center text-muted-foreground">
                {rules.noMatches ? t("factory-stock.noRowsMatchThe") : t("factory-stock.noIndependentStockMatches")}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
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

function salesHeadings(priceVisible: boolean) {
  return [
    factoryStockText("factory-stock.sacks"),
    "KG",
    ...(priceVisible
      ? [
          factoryStockText("factory-stock.refSacRevenue"),
          factoryStockText("factory-stock.wholeSale"),
          factoryStockText("factory-stock.allSaleLines"),
          factoryStockText("factory-stock.daybook"),
          factoryStockText("factory-stock.receiptRevenue"),
        ]
      : []),
  ];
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
  const numericHeadings = salesHeadings(report.priceVisible);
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
      <Table mobileLayout="cards" scrollLabel={t("factory-stock.refSacPosSale")}>
        {renderTableHeader(numericHeadings, report)}
        <TableBody>
          {filtered.slice(current * PAGE, (current + 1) * PAGE).map((row) => (
            <TableRow key={row.saleId}>
              <TableCell className="font-medium">
                {row.saleNumber}
                <span className="block text-xs text-muted-foreground">{row.date}</span>
              </TableCell>
              <TableCell>{row.locationName}</TableCell>
              <TableCell>{row.customerName}</TableCell>
              <TableCell>{row.paymentType}</TableCell>
              <TableCell>
                {row.status === "VOIDED" ? (
                  <StatusBadge status="cancelled" label={t("factory-stock.reversed")} />
                ) : row.status === "COMPLETED" ? (
                  <StatusBadge status="completed" />
                ) : (
                  <StatusBadge status="neutral" label={row.status} />
                )}
              </TableCell>
              <TableCell className="text-end tabular-nums">{formatCount(row.sackCount)}</TableCell>
              <TableCell className="text-end tabular-nums">{formatQuantity(row.kg, 3, 3)}</TableCell>
              {report.priceVisible && (
                <>
                  <ViewUsdCell className="text-end tabular-nums" value={row.refSacRevenueUsd} />
                  <ViewUsdCell className="text-end tabular-nums" value={row.wholeSaleUsd} />
                  <ViewUsdCell className="text-end tabular-nums" value={row.wholeLineTotalUsd} />
                  <ViewUsdCell className="text-end tabular-nums" value={row.daybookUsd} />
                  <TableCell className="text-end tabular-nums">
                    <ViewUsd value={row.voucherRevenueUsd} />
                    {row.receiptNumber && (
                      <span className="block text-xs text-muted-foreground">{row.receiptNumber}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {row.reconciliation === "review" && (
                      <StatusBadge status="error" label={t("factory-stock.needsReview")} />
                    )}
                    {row.reconciliation === "reversed" && (
                      <StatusBadge status="cancelled" label={t("factory-stock.reversedCleared")} />
                    )}
                    {row.reconciliation === "matched" && (
                      <StatusBadge status="verified" label={t("factory-stock.matched")} />
                    )}
                  </TableCell>
                </>
              )}
            </TableRow>
          ))}
          {!filtered.length && (
            <TableRow>
              <TableCell
                colSpan={5 + numericHeadings.length + (report.priceVisible ? 1 : 0)}
                className="py-6 text-center text-muted-foreground"
              >
                {rules.noMatches ? t("factory-stock.noRowsMatchThe") : t("factory-stock.noRefSacPos")}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <SalesSection current={current} totalPages={totalPages} filtered={filtered} setPage={setPage} />
    </div>
  );
}

function renderTableHeader(numericHeadings: string[], report: RefSacStockReport) {
  return (
    <TableHeader>
      <TableRow>
        <TableHead>
          <FactoryStockMessage k="factory-stock.saleDate" />
        </TableHead>
        <TableHead>
          <FactoryStockMessage k="factory-stock.location" />
        </TableHead>
        <TableHead>
          <FactoryStockMessage k="factory-stock.customer" />
        </TableHead>
        <TableHead>
          <FactoryStockMessage k="factory-stock.payment" />
        </TableHead>
        <TableHead>
          <FactoryStockMessage k="factory-stock.status" />
        </TableHead>
        {numericHeadings.map((heading) => (
          <TableHead key={heading} className="text-end">
            {heading}
          </TableHead>
        ))}
        {report.priceVisible && (
          <TableHead>
            <FactoryStockMessage k="factory-stock.reconciliation" />
          </TableHead>
        )}
      </TableRow>
    </TableHeader>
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
