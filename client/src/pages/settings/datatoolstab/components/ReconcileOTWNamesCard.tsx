import { getErrorDetails } from "@shared/errorUtils";
/**
 * ReconcileOTWNamesCard — extracted sub-component.
 *
 * Extracted from DataToolsTab.tsx during the Phase 4 god-file split.
 */
import { useState } from "react";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Loader2, RotateCcw } from "lucide-react";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsDataToolsCatalog, settingsDataToolsText } from "@/i18n/catalog/settings-data-tools";

export function ReconcileOTWNamesCard() {
  const { t } = useModuleTranslation(settingsDataToolsCatalog);
  const { toast } = useToast();
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<{ fixed: number; mergesChecked: number } | null>(null);

  async function handleRun() {
    setRunning(true);
    setResult(null);
    try {
      const res = await apiRequest("POST", "/api/stock-items/reconcile-otw-names", {});
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || settingsDataToolsText("settings-data-tools.reconcileFailed"));
      setResult(data);
      void queryClient.invalidateQueries({ queryKey: [API.containers.list.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/purchase-orders"] });
      toast({
        title:
          data.fixed > 0
            ? t("settings-data-tools.fixedOtwLineItem", { fixed: String(data.fixed) })
            : t("settings-data-tools.allOtwNamesAre"),
      });
    } catch (err) {
      toast({
        title: t("settings-data-tools.reconcileFailed"),
        description: getErrorDetails(err).message,
        variant: "destructive",
      });
    } finally {
      setRunning(false);
    }
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <RotateCcw className="h-4 w-4" />
          {t("settings-data-tools.reconcileOtwNames")}
        </CardTitle>
        <CardDescription className="text-xs">{t("settings-data-tools.rePointsAnyOn")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {result && (
          <Alert>
            <AlertDescription className="text-sm">
              {result.fixed > 0
                ? t("settings-data-tools.fixedLineItemS", {
                    fixed: String(result.fixed),
                    mergesChecked: String(result.mergesChecked),
                  })
                : t("settings-data-tools.nothingToFixChecked", { mergesChecked: String(result.mergesChecked) })}
            </AlertDescription>
          </Alert>
        )}
        <Button
          variant="outline"
          className="w-full"
          onClick={voidAsync(handleRun)}
          disabled={running}
          data-testid="button-reconcile-otw-names"
        >
          {running ? <Loader2 className="h-4 w-4 me-2 animate-spin" /> : <RotateCcw className="h-4 w-4 me-2" />}
          {running ? t("settings-data-tools.reconciling") : t("settings-data-tools.runReconcile")}
        </Button>
      </CardContent>
    </Card>
  );
}

// ── Merge Stock Items Launcher (unified dialog) ───────────────────────────────
