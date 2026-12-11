import { useState } from "react";
import { PaginationBar } from "@/components/PaginationBar";
import { StatusBadge } from "@/components/StatusBadge";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCount, formatQuantity } from "@/lib/formatNumber";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import type { RefSacStockReport } from "@shared/factoryRefSacReports";

const PAGE = 50;

export function RefSacStockReportTable({ report }: { report: RefSacStockReport }) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  const [page, setPage] = useState(0);
  const totalPages = Math.ceil(report.stock.length / PAGE);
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
          {report.stock.slice(current * PAGE, (current + 1) * PAGE).map((row) => (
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
                <TableCell className="text-end tabular-nums">{formatDisplayUsd(row.availableSellingUsd)}</TableCell>
              )}
            </TableRow>
          ))}
          {!report.stock.length && (
            <TableRow>
              <TableCell colSpan={2 + numericHeadings.length} className="py-6 text-center text-muted-foreground">
                No independent stock matches these filters.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <PaginationBar
        page={current + 1}
        totalPages={totalPages}
        total={report.stock.length}
        pageSize={PAGE}
        noun="stock rows"
        onPageChange={(value) => setPage(value - 1)}
      />
    </div>
  );
}

export function RefSacSalesReportTable({ report }: { report: RefSacStockReport }) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState("all");
  if (!report.priceVisible && status === "review") {
    setStatus("all");
    setPage(0);
  }
  const filtered = report.sales.filter(
    (row) => status === "all" || (status === "review" ? row.reconciliation === "review" : row.status === status)
  );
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
                  <TableCell className="text-end tabular-nums">{formatDisplayUsd(row.refSacRevenueUsd)}</TableCell>
                  <TableCell className="text-end tabular-nums">{formatDisplayUsd(row.wholeSaleUsd)}</TableCell>
                  <TableCell className="text-end tabular-nums">{formatDisplayUsd(row.wholeLineTotalUsd)}</TableCell>
                  <TableCell className="text-end tabular-nums">{formatDisplayUsd(row.daybookUsd)}</TableCell>
                  <TableCell className="text-end tabular-nums">
                    {formatDisplayUsd(row.voucherRevenueUsd)}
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
                No REF SAC POS sales match these filters.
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
