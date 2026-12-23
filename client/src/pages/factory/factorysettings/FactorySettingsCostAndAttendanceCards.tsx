// Extracted from ./FactorySettingsView.tsx to keep that module under the source-size cap.
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import type { useFactorySettingsModel } from "./useFactorySettingsModel";
import { useLocation } from "wouter";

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
  return (
    <Card className="md:col-span-2">
      <CardHeader>
        <CardTitle data-testid="text-section-cost">Cost Configuration</CardTitle>
        <CardDescription>Default cost parameters for profitability calculations</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid gap-6 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="laborCostPerKg">Labor Cost per KG</Label>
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
            <Label htmlFor="overheadPerKg">Overhead per KG</Label>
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
