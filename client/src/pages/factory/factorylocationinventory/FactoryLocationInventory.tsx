import { FactoryLocationInventoryLocationView } from "./FactoryLocationInventoryLocationView";
import { FactoryRelatedLinks } from "@/components/FactoryRelatedLinks";
import { useFactoryLocationInventory } from "./FactoryLocationInventoryModel";
import { FactoryLocationInventoryProductView } from "./FactoryLocationInventoryProductView";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

export default function FactoryLocationInventory() {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const inventory = useFactoryLocationInventory();
  return inventory.selectedLocation ? (
    <FactoryLocationInventoryProductView inventory={inventory} />
  ) : (
    <div className="min-w-0">
      <FactoryRelatedLinks
        className="justify-end px-4 pt-3 md:px-6"
        links={[
          { href: "/factory/stock-allocation-v5", label: t("factory-stock.stockAllocation") },
          { href: "/factory/sheets-sacks", label: t("factory-stock.sheetsSacks") },
        ]}
      />
      <FactoryLocationInventoryLocationView inventory={inventory} />
    </div>
  );
}
