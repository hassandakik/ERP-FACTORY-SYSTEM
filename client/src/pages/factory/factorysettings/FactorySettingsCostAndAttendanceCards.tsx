// Extracted from ./FactorySettingsView.tsx to keep that module under the source-size cap.
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import type { useFactorySettingsModel } from "./useFactorySettingsModel";
import { useLocation } from "wouter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

export type Props = {
  model: ReturnType<typeof useFactorySettingsModel>;
};

export function useFactorySettingsViewState({ model }: Props) {
  const [, navigate] = useLocation();
  const {
    settings,
    isLoading,
    loadError,
    retryLoad,
    mutation,
    handleToggle,
    handleNumberChange,
    handleSave,
    isDirty,
    handleReset,
    handleEnableAll,
  } = model;
  return {
    handleEnableAll,
    handleNumberChange,
    handleReset,
    handleSave,
    handleToggle,
    isDirty,
    isLoading,
    loadError,
    retryLoad,
    model,
    mutation,
    navigate,
    settings,
  };
}

export function FactorySettingsCostConfigCard({
  handleNumberChange,
  settings,
}: Pick<ReturnType<typeof useFactorySettingsViewState>, "handleNumberChange" | "settings">) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <Card className="md:col-span-2">
      <CardHeader>
        <CardTitle data-testid="text-section-cost">{t("factory-setup.costConfiguration")}</CardTitle>
        <CardDescription>{t("factory-setup.defaultCostParametersFor")}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid gap-6 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="laborCostPerKg">{t("factory-setup.laborCostPerKg")}</Label>
            <NumericInput
              id="laborCostPerKg"
              step="0.01"
              min="0"
              value={settings.laborCostPerKg}
              onChange={(event) => handleNumberChange("laborCostPerKg", event.target.value)}
              data-testid="input-laborCostPerKg"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="overheadPerKg">{t("factory-setup.overheadPerKg")}</Label>
            <NumericInput
              id="overheadPerKg"
              step="0.01"
              min="0"
              value={settings.overheadPerKg}
              onChange={(event) => handleNumberChange("overheadPerKg", event.target.value)}
              data-testid="input-overheadPerKg"
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
