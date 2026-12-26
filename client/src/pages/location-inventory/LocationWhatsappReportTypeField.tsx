// Extracted from ./LocationWhatsappScheduleDialogView.tsx
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

export function LocationWhatsappReportTypeField({
  includeCost,
  setIncludeCost,
  canSendWithCost,
}: {
  includeCost: boolean;
  setIncludeCost: Dispatch<SetStateAction<boolean>>;
  canSendWithCost: boolean;
}) {
  const { t, tNode } = useModuleTranslation(locationInventoryCatalog);
  return (
    <div className="space-y-2">
      <Label htmlFor="location-stock-report-type">{t("location-inventory.reportType")}</Label>
      <Select
        value={includeCost ? "with_cost" : "no_cost"}
        onValueChange={(value) => setIncludeCost(value === "with_cost")}
      >
        <SelectTrigger id="location-stock-report-type" data-testid="select-location-stock-report-type">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="no_cost">{t("location-inventory.withoutCost")}</SelectItem>
          <SelectItem value="with_cost" disabled={!canSendWithCost}>
            {tNode("location-inventory.withCost2", {
              value: canSendWithCost ? "" : ` ${t("location-inventory.permissionRequired")}`,
            })}
          </SelectItem>
        </SelectContent>
      </Select>
      {!canSendWithCost && (
        <p className="text-xs text-muted-foreground">{t("location-inventory.withCostRequiresBoth")}</p>
      )}
    </div>
  );
}
