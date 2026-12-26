// Extracted from ./FactorySettingsView.tsx
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { ToggleRight } from "lucide-react";
import type { useFactorySettingsViewBindings } from "./useFactorySettingsViewBindings";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

export function FactorySettingsEnableAllButton({
  handleEnableAll,
  mutation,
}: {
  handleEnableAll: () => void;
  mutation: ReturnType<typeof useFactorySettingsViewBindings>["mutation"];
}) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <div className="flex items-center justify-between flex-wrap gap-3">
      <PageHeader
        title={t("factory-setup.factorySettings")}
        subtitle={t("factory-setup.toggleFactoryIntelligenceFeatu")}
      />
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          onClick={handleEnableAll}
          disabled={mutation.isPending}
          data-testid="button-enable-all"
        >
          <ToggleRight className="h-4 w-4 me-2" />
          {t("factory-setup.enableAll")}
        </Button>
      </div>
    </div>
  );
}
