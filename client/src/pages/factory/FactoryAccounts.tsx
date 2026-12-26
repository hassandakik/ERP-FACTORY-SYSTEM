import Accounts from "@/pages/accounts/Accounts";
import { FactoryRelatedLinks } from "@/components/FactoryRelatedLinks";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

export default function FactoryAccounts() {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <div className="min-w-0">
      <FactoryRelatedLinks
        className="mb-3 justify-end"
        links={[{ href: "/factory/cost-centers", label: t("factory-setup.costCenters") }]}
      />
      <Accounts />
    </div>
  );
}
