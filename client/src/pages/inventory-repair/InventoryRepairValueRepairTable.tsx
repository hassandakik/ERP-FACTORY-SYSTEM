// Extracted from ./InventoryRepair.tsx
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DataTable } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle } from "lucide-react";
import { type ValueRepairRow } from "./InventoryRepairValueRepairControls";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { inventoryRepairCatalog } from "@/i18n/catalog/inventory-repair";

export function InventoryRepairValueRepairTable({ valueRepairRows }: { valueRepairRows: ValueRepairRow[] }) {
  const { t } = useModuleTranslation(inventoryRepairCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {t("inventory-repair.corruptedValueRows")}
          <Badge variant="secondary" className="ms-2">
            {valueRepairRows.length}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <Alert className="mb-4">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>{t("inventory-repair.theFollowingRowsHave")}</AlertDescription>
        </Alert>
        <DataTable
          emptyMessage=""
          rows={valueRepairRows}
          rowKey={(r) => r.id}
          rowProps={(_r, i) => ({ "data-testid": `row-value-repair-${i}` })}
          columns={[
            {
              id: "location",
              header: t("inventory-repair.location"),
              phone: "title",
              cellProps: (_d, i) => ({ "data-testid": `text-vr-location-${i}` }),
              cell: (r) => r.locationName,
            },
            {
              id: "item",
              header: t("inventory-repair.item"),
              cellProps: (_d, i) => ({ "data-testid": `text-vr-item-${i}` }),
              cell: (r) => r.stockItemName,
            },
            {
              id: "qty",
              header: t("inventory-repair.qty"),
              numeric: true,
              cellProps: (_d, i) => ({ "data-testid": `text-vr-qty-${i}` }),
              cell: (r) => r.quantity.toFixed(3),
            },
            {
              id: "oldRate",
              header: t("inventory-repair.oldRate"),
              numeric: true,
              cellProps: (_d, i) => ({ "data-testid": `text-vr-old-rate-${i}` }),
              cell: (r) => r.oldRate.toFixed(2),
            },
            {
              id: "oldValue",
              header: t("inventory-repair.oldValue"),
              numeric: true,
              cellProps: (_d, i) => ({ "data-testid": `text-vr-old-value-${i}` }),
              cell: (r) => r.oldValue.toFixed(2),
            },
            {
              id: "newRate",
              header: t("inventory-repair.newRate"),
              numeric: true,
              className: "text-success-soft-foreground",
              cellProps: (_d, i) => ({ "data-testid": `text-vr-new-rate-${i}` }),
              cell: (r) => r.newRate.toFixed(2),
            },
            {
              id: "newValue",
              header: t("inventory-repair.newValue"),
              numeric: true,
              className: "text-success-soft-foreground",
              cellProps: (_d, i) => ({ "data-testid": `text-vr-new-value-${i}` }),
              cell: (r) => r.newValue.toFixed(2),
            },
            {
              id: "reason",
              header: t("inventory-repair.reason"),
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
