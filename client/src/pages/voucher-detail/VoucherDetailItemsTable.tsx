/**
 * The Items table of one voucher document (Purchase/Sales lines).
 *
 * /api/voucher-detail/:voucherId returns every line of a voucher of the active
 * company. Item and Quantity rules narrow the lines on screen; Rate and Amount
 * are prices and costs and are not facets. The totals row is the document's
 * own server total and never follows a rule.
 */
import { Package } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { formatNumber } from "@/lib/formatNumber";
import { NoMatches } from "@/pages/stock-ledger/columnFilterParts";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import type { VoucherDetailData, VoucherItem } from "./VoucherDetailParts";

const voucherItemColumns = defineLoadedTableColumns(
  ["item", "qty"] as const,
  { item: "Name of Item", qty: "Quantity" },
  { item: "text", qty: "number" },
  {
    item: (row: VoucherItem) => (row.stockItemName?.trim() ? row.stockItemName.trim() : null),
    qty: (row: VoucherItem) => (Number.isFinite(row.quantity) ? String(row.quantity) : null),
  }
);

export function VoucherDetailItemsTable({
  data,
  formatAmount,
}: {
  data: VoucherDetailData;
  formatAmount: (value: number) => string;
}) {
  const { selectedCompany } = useCompany();
  const rules = useToolbarColumnRules(
    data.items,
    voucherItemColumns,
    `voucher-items:${selectedCompany?.id ?? "none"}:${data.id}`,
    "voucher-items",
    "Voucher items"
  );
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2">
          <Package className="h-4 w-4" />
          Name of Item
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {rules.controls}
        <div className="border rounded-lg overflow-x-auto">
          <Table mobileLayout="cards">
            <TableHeader className="sticky top-0 z-30 bg-background">
              <TableRow className="bg-muted/50">
                <TableHead>Name of Item</TableHead>
                <TableHead className="text-end w-24">Quantity</TableHead>
                <TableHead className="text-end w-24">Rate</TableHead>
                <TableHead className="text-center w-16">per</TableHead>
                <TableHead className="text-end w-28">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rules.noMatches && <NoMatches colSpan={5} />}
              {rules.filteredRows.map((item, index) => (
                <TableRow key={item.id || index} data-testid={`row-item-${index}`}>
                  <TableCell className="font-medium">{item.stockItemName}</TableCell>
                  <TableCell className="text-end font-mono">
                    {formatNumber(item.quantity, 0)} {item.unit}
                  </TableCell>
                  <TableCell className="text-end font-mono">{formatAmount(item.rate)}</TableCell>
                  <TableCell className="text-center text-sm text-muted-foreground">{item.unit}</TableCell>
                  <TableCell className="text-end font-mono">{formatAmount(item.amount)}</TableCell>
                </TableRow>
              ))}

              {/* Totals: the whole document, whatever the rules show */}
              <TableRow className="bg-primary/10 font-bold border-t-2">
                <TableCell></TableCell>
                <TableCell className="text-end font-mono">
                  {formatNumber(data.totals.quantity)} {data.items[0]?.unit || ""}
                </TableCell>
                <TableCell></TableCell>
                <TableCell></TableCell>
                <TableCell className="text-end font-mono">{formatAmount(data.totals.amount)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
