import FactoryContainers from "@/pages/factory/factory-containers/FactoryContainers";
import { FactoryRelatedLinks } from "@/components/FactoryRelatedLinks";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

export default function FactoryContainersHub() {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <div className="flex flex-col h-full overflow-auto p-4">
      <FactoryRelatedLinks
        className="mb-3 justify-end"
        links={[{ href: "/factory/stock-allocation-v5", label: t("factory-setup.stockAllocation") }]}
      />
      <FactoryContainers />
    </div>
  );
}
