import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { StockReportColumnControls, useStockReportColumnMenus } from "@/pages/stock-ledger/stockReportColumnMenus";
// Extracted from ./SpContainerDetailView.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SpContainerDetail } from "@/pages/containers/types";

export function SpContainerPrepaidChargesCard({ spc }: { spc: SpContainerDetail }) {
  const fmt2 = useDisplayUsdFormatter();
  const menus = useStockReportColumnMenus(
    spc.prepaid ?? [],
    [
      { id: "type", label: "Type", kind: "text", value: (row) => row.chargeType?.replace(/_/g, " ") },
      { id: "description", label: "Description", kind: "text", value: (row) => row.notes || row.agentName },
      { id: "amount", label: "Amount", kind: "number", value: (row) => row.amountPaidUsd },
      { id: "date", label: "Date", kind: "date", value: (row) => row.prepaidDate },
    ],
    String(spc.id),
    "sp-prepaid"
  );
  return (
    <Card>
      <CardHeader className="px-4 pt-4 pb-2">
        <CardTitle className="text-sm">Prepaid Charges</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <StockReportColumnControls menus={menus} allSurfaces />
        <Table mobileLayout="cards">
          <TableHeader>
            <TableRow>
              <TableHead>Type</TableHead>
              <TableHead>Description</TableHead>
              <TableHead className="text-end">Amount</TableHead>
              <TableHead>Date</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {menus.filteredRows.map((charge) => (
              <TableRow key={charge.id}>
                <TableCell className="text-sm capitalize">{charge.chargeType?.replace(/_/g, " ") ?? "—"}</TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {charge.notes || charge.agentName || "—"}
                </TableCell>
                <TableCell className="text-end text-sm tabular-nums font-medium">
                  {fmt2(charge.amountPaidUsd)}
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{charge.prepaidDate ?? "—"}</TableCell>
              </TableRow>
            ))}
            {menus.filteredRows.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="text-center text-muted-foreground">
                  No matching prepaid charges
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
