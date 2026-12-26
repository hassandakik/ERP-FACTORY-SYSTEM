import { Languages } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { FactoryCatalogTranslationEditor } from "@/components/FactoryCatalogTranslationEditor";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

/**
 * Arabic names for existing bale products and categories, picked from a list.
 * Bale Products edits the same fields inline; this page reaches records that
 * are not on screen there.
 */
export default function FactoryCatalogTranslations() {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <div className="space-y-4">
      <PageHeader
        title={t("factory-setup.catalogTranslations")}
        subtitle={t("factory-setup.editTheArabicText")}
        icon={<Languages className="h-5 w-5" />}
      >
        <FactoryCatalogTranslationEditor />
      </PageHeader>
    </div>
  );
}
