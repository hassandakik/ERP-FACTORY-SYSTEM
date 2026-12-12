import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
// Extracted from ./SpContainerDetailView.tsx
import { CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SpContainerDetail } from "@/pages/containers/types";

export function SpContainerOffloadChargesTable({ spc }: { spc: SpContainerDetail }) {
  const fmt2 = useDisplayUsdFormatter();
  return (
    <CardContent className="p-0">
      {(spc.offloadCharges ?? []).length > 0 ? (
        <Table mobileLayout="cards">
          <TableHeader>
            <TableRow>
              <TableHead>Type</TableHead>
              <TableHead>Description</TableHead>
              <TableHead className="text-end">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(spc.offloadCharges ?? []).map((charge) => (
              <TableRow key={charge.id}>
                <TableCell className="text-sm capitalize">{charge.chargeType?.replace(/_/g, " ") ?? "—"}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{charge.description || "—"}</TableCell>
                <TableCell className="text-end text-sm tabular-nums font-medium">{fmt2(charge.amountUsd)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <p className="px-4 pb-4 text-sm text-muted-foreground">No charges recorded.</p>
      )}
    </CardContent>
  );
}
