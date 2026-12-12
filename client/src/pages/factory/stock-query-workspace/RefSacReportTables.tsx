import { useState } from "react";
import { PaginationBar } from "@/components/PaginationBar";
import { StatusBadge } from "@/components/StatusBadge";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCount, formatQuantity } from "@/lib/formatNumber";
import { ViewUsd } from "@/components/ViewUsd";
import type { RefSacStockReport } from "@shared/factoryRefSacReports";
import type { RefSacSaleRow, RefSacStockRow } from "@shared/factoryRefSacReportMath";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";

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
  {
    location: "Location",
    product: "Product",
    article: "Article code",
    openMasters: "Open masters",
    available: "Available sacks",
    physicalKg: "Physical kg",
    sold: "Sold sacks",
  },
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
  {
    sale: "Sale",
    date: "Date",
    location: "Location",
    customer: "Customer",
    payment: "Payment",
    sacks: "Sacks",
    kg: "KG",
  },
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
  const [page, setPage] = useState(0);
  const rules = useToolbarColumnRules(
    report.stock,
    refSacStockColumns,
    String(report.companyId),
    "ref-sac-stock",
    "REF SAC stock column filters",
    () => setPage(0)
  );
  const rows = rules.filteredRows;
  const totalPages = Math.ceil(rows.length / PAGE);
  const current = Math.min(page, Math.max(0, totalPages - 1));
  const numericHeadings = [
    "Open masters",
    "Remaining master kg",
    "Available sacks",
    "Available sack kg",
    "Physical kg",
    "Sold sacks",
    "Sold kg",
    ...(report.priceVisible ? ["Selling value"] : []),
  ];
  return (
    <div className="space-y-2">
      {rules.controls}
      <Table mobileLayout="cards" scrollLabel="Independent master bale and REF SAC stock">
        <TableHeader>
          <TableRow>
            <TableHead>Location</TableHead>
            <TableHead>Product</TableHead>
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
              {report.priceVisible && (
                <TableCell className="text-end tabular-nums">
                  <ViewUsd value={row.availableSellingUsd} />
                </TableCell>
              )}
            </TableRow>
          ))}
          {!rows.length && (
            <TableRow>
              <TableCell colSpan={2 + numericHeadings.length} className="py-6 text-center text-muted-foreground">
                {rules.noMatches ? "No rows match the column filters" : "No independent stock matches these filters."}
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
        noun="stock rows"
        onPageChange={(value) => setPage(value - 1)}
      />
    </div>
  );
}

export function RefSacSalesReportTable({ report }: { report: RefSacStockReport }) {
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
    "REF SAC sales column filters",
    () => setPage(0)
  );
  const filtered = rules.filteredRows;
  const totalPages = Math.ceil(filtered.length / PAGE);
  const current = Math.min(page, Math.max(0, totalPages - 1));
  const numericHeadings = [
    "Sacks",
    "KG",
    ...(report.priceVisible ? ["REF SAC revenue", "Whole sale", "All sale lines", "Daybook", "Receipt revenue"] : []),
  ];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">REF SAC POS sales</h4>
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor="ref-sac-sales-status">Status</Label>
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
              <SelectItem value="all">All sales</SelectItem>
              <SelectItem value="COMPLETED">Completed</SelectItem>
              <SelectItem value="VOIDED">Reversed</SelectItem>
              {report.priceVisible && <SelectItem value="review">Needs review</SelectItem>}
            </SelectContent>
          </Select>
        </div>
      </div>
      {rules.controls}
      <Table mobileLayout="cards" scrollLabel="REF SAC POS sale reconciliation">
        <TableHeader>
          <TableRow>
            <TableHead>Sale / date</TableHead>
            <TableHead>Location</TableHead>
            <TableHead>Customer</TableHead>
            <TableHead>Payment</TableHead>
            <TableHead>Status</TableHead>
            {numericHeadings.map((heading) => (
              <TableHead key={heading} className="text-end">
                {heading}
              </TableHead>
            ))}
            {report.priceVisible && <TableHead>Reconciliation</TableHead>}
          </TableRow>
        </TableHeader>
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
                  <StatusBadge status="cancelled" label="Reversed" />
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
                  <TableCell className="text-end tabular-nums">
                    <ViewUsd value={row.refSacRevenueUsd} />
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    <ViewUsd value={row.wholeSaleUsd} />
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    <ViewUsd value={row.wholeLineTotalUsd} />
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    <ViewUsd value={row.daybookUsd} />
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    <ViewUsd value={row.voucherRevenueUsd} />
                    {row.receiptNumber && (
                      <span className="block text-xs text-muted-foreground">{row.receiptNumber}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {row.reconciliation === "review" && <StatusBadge status="error" label="Needs review" />}
                    {row.reconciliation === "reversed" && <StatusBadge status="cancelled" label="Reversed / cleared" />}
                    {row.reconciliation === "matched" && <StatusBadge status="verified" label="Matched" />}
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
                {rules.noMatches ? "No rows match the column filters" : "No REF SAC POS sales match these filters."}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <PaginationBar
        page={current + 1}
        totalPages={totalPages}
        total={filtered.length}
        pageSize={PAGE}
        noun="sales"
        onPageChange={(value) => setPage(value - 1)}
      />
    </div>
  );
}
