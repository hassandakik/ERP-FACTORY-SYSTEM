// Extracted from ./FactoryStockItemDetail.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Ship } from "lucide-react";
import { fmt, type BaleProductDetail } from "./FactoryStockItemDetailSection1";

export function FactoryStockItemDetailSection3({ data }: { data: BaleProductDetail }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Ship className="h-4 w-4" />
          Loaded in Containers (On The Way)
        </CardTitle>
      </CardHeader>
      <CardContent>
        {data.loaded.length === 0 ? (
          <div className="py-6 text-center text-muted-foreground text-sm">No bales currently in loading</div>
        ) : (
          <div className="table-responsive">
            <Table mobileLayout="cards">
              <TableHeader className="sticky top-0 z-30 bg-background">
                <TableRow>
                  <TableHead>Invoice</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Container</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.loaded.map((row, i) => (
                  <TableRow key={i} data-testid={`row-loaded-${i}`}>
                    <TableCell className="text-sm font-mono">{row.invoiceNumber}</TableCell>
                    <TableCell className="text-sm">{row.customerName}</TableCell>
                    <TableCell className="text-sm font-mono">{row.containerNumber || "—"}</TableCell>
                    <TableCell className="text-right font-mono text-sm">{row.qty}</TableCell>
                    <TableCell className="text-right font-mono text-sm">{fmt(parseFloat(row.total))}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter className="sticky bottom-0 z-20 bg-background">
                <TableRow className="font-semibold text-sm">
                  <TableCell colSpan={3}>Total</TableCell>
                  <TableCell className="text-right font-mono">{data.loaded.reduce((s, r) => s + r.qty, 0)}</TableCell>
                  <TableCell className="text-right font-mono">
                    {fmt(data.loaded.reduce((s, r) => s + parseFloat(r.total), 0))}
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
