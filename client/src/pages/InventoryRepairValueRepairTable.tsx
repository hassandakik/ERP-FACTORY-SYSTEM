// Extracted from ./InventoryRepair.tsx
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DataTable } from "@/components/ui/data-table";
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
        <DataTable
          emptyMessage=""
          rows={valueRepairRows}
          rowKey={(r) => r.id}
          rowProps={(_r, i) => ({ "data-testid": `row-value-repair-${i}` })}
          columns={[
            {
              id: "location",
              header: "Location",
              phone: "title",
              cellProps: (_d, i) => ({ "data-testid": `text-vr-location-${i}` }),
              cell: (r) => r.locationName,
            },
            {
              id: "item",
              header: "Item",
              cellProps: (_d, i) => ({ "data-testid": `text-vr-item-${i}` }),
              cell: (r) => r.stockItemName,
            },
            {
              id: "qty",
              header: "Qty",
              numeric: true,
              cellProps: (_d, i) => ({ "data-testid": `text-vr-qty-${i}` }),
              cell: (r) => r.quantity.toFixed(3),
            },
            {
              id: "oldRate",
              header: "Old Rate",
              numeric: true,
              cellProps: (_d, i) => ({ "data-testid": `text-vr-old-rate-${i}` }),
              cell: (r) => r.oldRate.toFixed(2),
            },
            {
              id: "oldValue",
              header: "Old Value",
              numeric: true,
              cellProps: (_d, i) => ({ "data-testid": `text-vr-old-value-${i}` }),
              cell: (r) => r.oldValue.toFixed(2),
            },
            {
              id: "newRate",
              header: "New Rate",
              numeric: true,
              className: "text-green-600 dark:text-green-400",
              cellProps: (_d, i) => ({ "data-testid": `text-vr-new-rate-${i}` }),
              cell: (r) => r.newRate.toFixed(2),
            },
            {
              id: "newValue",
              header: "New Value",
              numeric: true,
              className: "text-green-600 dark:text-green-400",
              cellProps: (_d, i) => ({ "data-testid": `text-vr-new-value-${i}` }),
              cell: (r) => r.newValue.toFixed(2),
            },
            {
              id: "reason",
              header: "Reason",
              phone: "wide",
              className: "text-sm text-muted-foreground",
              cellProps: (_d, i) => ({ "data-testid": `text-vr-reason-${i}` }),
              cell: (r) => r.reason,
            },
          ]}
        />
      </CardContent>
    </Card>
  );
}
