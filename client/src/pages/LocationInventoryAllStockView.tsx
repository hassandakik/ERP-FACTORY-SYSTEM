import { CompanyStockScope } from "./location-inventory/CompanyStockScope";
// Extracted from ./LocationInventory.tsx
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { CombinedStockView } from "./location-inventory/CombinedStockView";
import type { InventoryLocation as Location, StockMovementItem } from "./location-inventory/locationInventoryTypes";
import type { StockCategory } from "./location-inventory/locationInventoryFeatureTypes";
import type { AllStockViewState } from "./location-inventory/useAllStockView";
import type { AuthMe } from "@shared/apiTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

export interface LocationInventoryAllStockViewProps {
  allStock: AllStockViewState;
  locations: Location[];
  categoriesList: StockCategory[];
  posUser: AuthMe | undefined;
  onBack: () => void;
  openMovement: (item: StockMovementItem) => void;
}

export function LocationInventoryAllStockView({
  allStock,
  locations,
  categoriesList,
  posUser,
  onBack,
  openMovement,
}: LocationInventoryAllStockViewProps) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const { formatAmount } = useCurrencyContext();
  return (
    <div className="py-3 sm:p-6">
      <div className="flex items-center gap-2 mb-4">
        <Button variant="ghost" size="sm" className="gap-1" onClick={onBack}>
          <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" /> {t("location-inventory.back")}
        </Button>
      </div>
      <CompanyStockScope disabled={!!posUser}>
        <CombinedStockView
          {...allStock}
          allLocations={locations}
          categoriesList={categoriesList}
          openMovement={(l, n, sId, sName) =>
            openMovement({ stockItemId: sId, stockItemName: sName, locationId: l, locationName: n })
          }
          formatAmount={formatAmount}
          posUser={posUser}
        />
      </CompanyStockScope>
    </div>
  );
}
