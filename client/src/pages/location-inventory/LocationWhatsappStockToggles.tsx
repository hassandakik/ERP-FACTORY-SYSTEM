// Extracted from ./LocationWhatsappScheduleDialogView.tsx
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

export function LocationWhatsappStockToggles({
  includeZeroStock,
  setIncludeZeroStock,
  includeNegativeStock,
  setIncludeNegativeStock,
}: {
  includeZeroStock: boolean;
  setIncludeZeroStock: Dispatch<SetStateAction<boolean>>;
  includeNegativeStock: boolean;
  setIncludeNegativeStock: Dispatch<SetStateAction<boolean>>;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="flex items-center justify-between gap-3 rounded-md border p-3">
        <div>
          <Label htmlFor="location-stock-zero">{t("location-inventory.includeZeroStock")}</Label>
          <p className="text-xs text-muted-foreground">{t("location-inventory.addItemsWhoseCurrent")}</p>
        </div>
        <Switch
          id="location-stock-zero"
          checked={includeZeroStock}
          onCheckedChange={setIncludeZeroStock}
          data-testid="switch-location-stock-zero"
        />
      </div>
      <div className="flex items-center justify-between gap-3 rounded-md border p-3">
        <div>
          <Label htmlFor="location-stock-negative">{t("location-inventory.includeNegativeStock")}</Label>
          <p className="text-xs text-muted-foreground">{t("location-inventory.includeNegativeQuantitiesIn")}</p>
        </div>
        <Switch
          id="location-stock-negative"
          checked={includeNegativeStock}
          onCheckedChange={setIncludeNegativeStock}
          data-testid="switch-location-stock-negative"
        />
      </div>
    </div>
  );
}
