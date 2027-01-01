// Extracted from ./SilentProductionDialog.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import type { Dispatch, SetStateAction } from "react";
import type { DataToolsStockItem, LocationInventoryRow, SilentProdItemRow, SilentProdType } from "./types";
import { SilentProductionDialogSectionContent } from "./SilentProductionDialogSectionContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsDataToolsCatalog } from "@/i18n/catalog/settings-data-tools";

/** Manual-entry mode of the silent production dialog; the dialog owns the state. */
export interface SilentProductionManualEntryProps {
  allStockItems: DataToolsStockItem[];
  setSilentProdItems: Dispatch<SetStateAction<SilentProdItemRow[]>>;
  setSilentProdSearchTerm: (term: string) => void;
  setSilentProdType: (type: SilentProdType) => void;
  silentLocInventory: LocationInventoryRow[];
  silentLocInventoryLoading: boolean;
  silentProdItems: SilentProdItemRow[];
  silentProdLocId: string;
  silentProdSearchTerm: string;
  silentProdType: SilentProdType;
}

/** Choose between production and consumption. */
function SilentTypeButtons({
  silentProdType,
  setSilentProdType,
}: {
  silentProdType: SilentProdType;
  setSilentProdType: (type: SilentProdType) => void;
}) {
  const { t } = useModuleTranslation(settingsDataToolsCatalog);
  return (
    <div className="flex gap-2">
      <Button
        type="button"
        variant={silentProdType === "Production" ? "default" : "outline"}
        size="sm"
        onClick={() => setSilentProdType("Production")}
        data-testid="button-type-production"
      >
        {t("settings-data-tools.production2")}
      </Button>
      <Button
        type="button"
        variant={silentProdType === "Consumption" ? "default" : "outline"}
        size="sm"
        onClick={() => setSilentProdType("Consumption")}
        data-testid="button-type-consumption"
      >
        {t("settings-data-tools.consumption2")}
      </Button>
    </div>
  );
}

export function SilentProductionDialogSection({
  allStockItems,
  setSilentProdItems,
  setSilentProdSearchTerm,
  setSilentProdType,
  silentLocInventory,
  silentLocInventoryLoading,
  silentProdItems,
  silentProdLocId,
  silentProdSearchTerm,
  silentProdType,
}: SilentProductionManualEntryProps) {
  return (
    <>
      <SilentTypeButtons silentProdType={silentProdType} setSilentProdType={setSilentProdType} />

      <SilentProductionDialogSectionContent
        allStockItems={allStockItems}
        setSilentProdItems={setSilentProdItems}
        setSilentProdSearchTerm={setSilentProdSearchTerm}
        silentLocInventory={silentLocInventory}
        silentLocInventoryLoading={silentLocInventoryLoading}
        silentProdItems={silentProdItems}
        silentProdLocId={silentProdLocId}
        silentProdSearchTerm={silentProdSearchTerm}
        silentProdType={silentProdType}
      />
    </>
  );
}
