// Extracted from ./InventoryRepair.tsx
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle } from "lucide-react";
import { type ValueRepairRow } from "./InventoryRepairValueRepairControls";

export function InventoryRepairValueRepairTable({ valueRepairRows }: { valueRepairRows: ValueRepairRow[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          Corrupted Value Rows
          <Badge variant="secondary" className="ml-2">
            {valueRepairRows.length}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <Alert className="mb-4">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            The following rows have invalid valuation and will be corrected if you finalize. Quantities will remain
            unchanged — only rate and value will be updated.
          </AlertDescription>
        </Alert>
        <div className="overflow-auto">
          <Table mobileLayout="cards">
            <TableHeader className="sticky top-0 z-30 bg-background">
              <TableRow>
                <TableHead>Location</TableHead>
                <TableHead>Item</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead className="text-right">Old Rate</TableHead>
                <TableHead className="text-right">Old Value</TableHead>
                <TableHead className="text-right">New Rate</TableHead>
                <TableHead className="text-right">New Value</TableHead>
                <TableHead>Reason</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {valueRepairRows.map((r, i) => (
                <TableRow key={r.id} data-testid={`row-value-repair-${i}`}>
                  <TableCell data-testid={`text-vr-location-${i}`}>{r.locationName}</TableCell>
                  <TableCell data-testid={`text-vr-item-${i}`}>{r.stockItemName}</TableCell>
                  <TableCell className="text-right" data-testid={`text-vr-qty-${i}`}>
                    {r.quantity.toFixed(3)}
                  </TableCell>
                  <TableCell className="text-right" data-testid={`text-vr-old-rate-${i}`}>
                    {r.oldRate.toFixed(2)}
                  </TableCell>
                  <TableCell className="text-right" data-testid={`text-vr-old-value-${i}`}>
                    {r.oldValue.toFixed(2)}
                  </TableCell>
                  <TableCell
                    className="text-right text-green-600 dark:text-green-400"
                    data-testid={`text-vr-new-rate-${i}`}
                  >
                    {r.newRate.toFixed(2)}
                  </TableCell>
                  <TableCell
                    className="text-right text-green-600 dark:text-green-400"
                    data-testid={`text-vr-new-value-${i}`}
                  >
                    {r.newValue.toFixed(2)}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground" data-testid={`text-vr-reason-${i}`}>
                    {r.reason}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
