import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
// Extracted from ./SpContainerDetailView.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SpContainerDetail } from "@/pages/containers/types";

export function SpContainerPrepaidChargesCard({ spc }: { spc: SpContainerDetail }) {
  const fmt2 = useDisplayUsdFormatter();
  return (
    <Card>
      <CardHeader className="px-4 pt-4 pb-2">
        <CardTitle className="text-sm">Prepaid Charges</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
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
            {(spc.prepaid ?? []).map((charge) => (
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
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
