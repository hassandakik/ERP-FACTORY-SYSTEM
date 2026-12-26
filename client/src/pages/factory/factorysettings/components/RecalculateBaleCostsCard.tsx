/**
 * RecalculateBaleCostsCard — extracted sub-component.
 *
 * Extracted from FactorySettings.tsx during the Phase 4 god-file split.
 */
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { factoryApiRequest } from "@/lib/factoryApi";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, Wrench } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";
import { saveErrorToast } from "@/lib/saveErrorToast";

export function RecalculateBaleCostsCard() {
  const { t, tNode } = useModuleTranslation(factorySetupCatalog);
  const { toast } = useToast();
  const [result, setResult] = useState<{ balesUpdated: number } | null>(null);
  const mutation = useMutation({
    mutationFn: async () => {
      const res = await factoryApiRequest("POST", "/api/factory/raw-stock/recalculate-bale-costs");
      return res.json();
    },
    onSuccess: (data) => {
      setResult(data);
      toast({ title: t("factory-setup.done"), description: data.message });
    },
    onError: saveErrorToast(toast, { title: t("factory-setup.failed") }),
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
