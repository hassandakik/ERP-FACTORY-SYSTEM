// Extracted from ./FactoryStockItemDetail.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TrendingUp } from "lucide-react";
import { fmt, type BaleProductDetail } from "./FactoryStockItemDetailSection1";

export function FactoryStockItemDetailSection2({
  data,
  formatDisplayDate,
}: {
  data: BaleProductDetail;
  formatDisplayDate: (date: Date | string) => string;
}) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <TrendingUp className="h-4 w-4" />
          Sales
        </CardTitle>
      </CardHeader>
      <CardContent>
        {data.sales.length === 0 ? (
          <div className="py-6 text-center text-muted-foreground text-sm">No sales recorded</div>
        ) : (
          <div className="table-responsive">
            <Table mobileLayout="cards">
              <TableHeader className="sticky top-0 z-30 bg-background">
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Invoice</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Price/Bale</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.sales.map((row, i) => (
                  <TableRow key={i} data-testid={`row-sale-${i}`}>
                    <TableCell className="text-sm whitespace-nowrap">
                      {formatDisplayDate(new Date(row.orderDate + "T00:00:00"))}
                    </TableCell>
                    <TableCell className="text-sm">{row.customerName}</TableCell>
                    <TableCell className="text-sm font-mono">{row.invoiceNumber}</TableCell>
                    <TableCell className="text-right font-mono text-sm">{row.qty}</TableCell>
                    <TableCell className="text-right font-mono text-sm">{fmt(parseFloat(row.pricePerBale))}</TableCell>
                    <TableCell className="text-right font-mono text-sm">{fmt(parseFloat(row.total))}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter className="sticky bottom-0 z-20 bg-background">
                <TableRow className="font-semibold text-sm">
                  <TableCell colSpan={3}>Total</TableCell>
                  <TableCell className="text-right font-mono">{data.sales.reduce((s, r) => s + r.qty, 0)}</TableCell>
                  <TableCell></TableCell>
                  <TableCell className="text-right font-mono">
                    {fmt(data.sales.reduce((s, r) => s + parseFloat(r.total), 0))}
                  </TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
