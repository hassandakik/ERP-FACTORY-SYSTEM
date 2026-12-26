// Extracted from ./InventoryRepair.tsx
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Loader2, Search, Wrench, ShieldAlert } from "lucide-react";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { inventoryRepairCatalog } from "@/i18n/catalog/inventory-repair";

export interface ValueRepairRow {
  id: number;
  locationId: number;
  locationName: string;
  stockItemId: number;
  stockItemName: string;
  quantity: number;
  oldRate: number;
  oldValue: number;
  newRate: number;
  newValue: number;
  reason: string;
}

export function InventoryRepairValueRepairControls({
  previewValueRepair,
  valueRepairState,
  valueRepairRows,
  finalizeValueRepair,
}: {
  previewValueRepair: () => Promise<void>;
  valueRepairState: "idle" | "previewing" | "previewed" | "finalizing";
  valueRepairRows: ValueRepairRow[];
  finalizeValueRepair: () => Promise<void>;
}) {
  const { t, tNode } = useModuleTranslation(inventoryRepairCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 flex-wrap">
          <ShieldAlert className="h-5 w-5" />
          {t("inventory-repair.inventoryValueRepair")}
        </CardTitle>
        <CardDescription>{t("inventory-repair.detectsInventoryRowsWith")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-3">
        <Button
          onClick={voidAsync(previewValueRepair)}
          disabled={valueRepairState === "previewing" || valueRepairState === "finalizing"}
          variant="outline"
          data-testid="button-preview-value-repair"
        >
          {valueRepairState === "previewing" ? (
            <Loader2 className="me-2 h-4 w-4 animate-spin" />
          ) : (
            <Search className="me-2 h-4 w-4" />
          )}
          {t("inventory-repair.previewInventoryValueRepair")}
        </Button>

        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              disabled={valueRepairState !== "previewed" || valueRepairRows.length === 0}
              variant="default"
              data-testid="button-finalize-value-repair"
            >
              {valueRepairState === "finalizing" ? (
                <Loader2 className="me-2 h-4 w-4 animate-spin" />
              ) : (
                <Wrench className="me-2 h-4 w-4" />
              )}
              {t("inventory-repair.finalizeRepair")}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("inventory-repair.confirmValueRepair")}</AlertDialogTitle>
              <AlertDialogDescription>
                {tNode("inventory-repair.thisWillUpdateInventory2", { count: valueRepairRows.length })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel data-testid="button-cancel-value-repair">
                {t("inventory-repair.cancel")}
              </AlertDialogCancel>
              <AlertDialogAction onClick={voidAsync(finalizeValueRepair)} data-testid="button-confirm-value-repair">
                {t("inventory-repair.yesFinalizeRepair")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  );
}
