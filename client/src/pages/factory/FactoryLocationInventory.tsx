import { FactoryLocationInventoryLocationView } from "./FactoryLocationInventoryLocationView";
import { FactoryRelatedLinks } from "@/components/FactoryRelatedLinks";
import { useFactoryLocationInventory } from "./FactoryLocationInventoryModel";
import { FactoryLocationInventoryProductView } from "./FactoryLocationInventoryProductView";
import { FactoryRefSacReportPanel } from "./FactoryRefSacReportPanel";

export default function FactoryLocationInventory() {
  const inventory = useFactoryLocationInventory();
  return inventory.selectedLocation ? (
    <div className="min-w-0"><FactoryLocationInventoryProductView inventory={inventory} /><div className="px-4 pb-6 md:px-6"><FactoryRefSacReportPanel source="location-inventory" locationId={String(inventory.selectedLocation.id)} hideSellingPrice={inventory.hideSellingPrice}/></div></div>
  ) : (
    <div className="min-w-0">
      <FactoryRelatedLinks
        className="justify-end px-4 pt-3 md:px-6"
        links={[
          { href: "/factory/stock-allocation-v5", label: "Stock Allocation" },
          { href: "/factory/sheets-sacks", label: "Sheets & Sacks" },
        ]}
      />
      <FactoryLocationInventoryLocationView inventory={inventory} />
      <div className="px-4 pb-6 md:px-6"><FactoryRefSacReportPanel source="location-inventory" hideSellingPrice={inventory.hideSellingPrice}/></div>
    </div>
  );
}
