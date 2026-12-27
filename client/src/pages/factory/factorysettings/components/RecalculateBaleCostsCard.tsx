/**
 * RecalculateBaleCostsCard — extracted sub-component.
 *
 * Extracted from FactorySettings.tsx during the Phase 4 god-file split.
 */
import { useState } from "react";
import { useSaveAction } from "@/hooks/use-save-action";
import { factoryApiRequest } from "@/lib/factoryApi";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, Wrench } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

export function RecalculateBaleCostsCard() {
  const { t, tNode } = useModuleTranslation(factorySetupCatalog);
  const [result, setResult] = useState<{ balesUpdated: number } | null>(null);
  const mutation = useSaveAction({
    mutationFn: async () => {
      const res = await factoryApiRequest("POST", "/api/factory/raw-stock/recalculate-bale-costs");
      return res.json();
    },
    success: (data) => ({ title: t("factory-setup.done"), description: data.message }),
    onSaved: (data) => {
      setResult(data);
    },
    errorTitle: t("factory-setup.failed"),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Wrench className="h-5 w-5 text-muted-foreground" />
          {t("factory-setup.recalculateOldBaleCosts")}
        </CardTitle>
        <CardDescription>{t("factory-setup.updatesTheCostKg")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {result && (
          <p className="text-sm text-muted-foreground">
            {tNode("factory-setup.lastRunUpdatedBale", { balesUpdated: result.balesUpdated })}
          </p>
        )}
        <Button
          onClick={() => mutation.mutate()}
          disabled={mutation.isPending}
          data-testid="button-recalculate-bale-costs"
        >
          {mutation.isPending ? <Loader2 className="h-4 w-4 me-2 animate-spin" /> : <Wrench className="h-4 w-4 me-2" />}
          {t("factory-setup.recalculateBaleCosts")}
        </Button>
      </CardContent>
    </Card>
  );
}
