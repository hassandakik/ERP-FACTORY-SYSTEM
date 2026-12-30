import { useState, useEffect } from "react";
import { Power, WifiOff } from "lucide-react";
import { useSaveAction } from "@/hooks/use-save-action";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSessionsCatalog } from "@/i18n/catalog/settings-sessions";
import { SYSTEM_AVAILABILITY_CONTROL_PATH, type SystemAvailability } from "@shared/systemAvailability";
import { systemAvailabilityQueryKey, useSystemAvailability } from "@/lib/api/systemAvailability";

export function GlobalSystemOfflineCard() {
  const { t } = useModuleTranslation(settingsSessionsCatalog);
  const { data, isError } = useSystemAvailability();
  const [now, setNow] = useState(Date.now);
  const remaining = Math.max(0, Math.ceil(((data?.offlineUntil ?? 0) - now) / 1000));
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  const save = useSaveAction({
    mutationFn: async (offline: boolean): Promise<SystemAvailability> => {
      const response = await apiRequest("POST", SYSTEM_AVAILABILITY_CONTROL_PATH, { offline });
      return response.json();
    },
    onSaved: (status) => {
      setNow(Date.now());
      queryClient.setQueryData(systemAvailabilityQueryKey, status);
    },
    invalidate: [systemAvailabilityQueryKey],
    errorTitle: t("settings-sessions.systemOfflineFailed"),
  });

  return (
    <Card data-testid="card-system-offline">
      <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
        <div className="space-y-1">
          <h3 className="font-semibold">{t("settings-sessions.systemOfflineControl")}</h3>
          <p className="text-sm text-muted-foreground">
            {remaining > 0
              ? t("settings-sessions.systemOfflineRemaining", { seconds: remaining })
              : t("settings-sessions.systemOfflineDescription")}
          </p>
        </div>
        {remaining > 0 ? (
          <Button onClick={() => save.mutate(false)} disabled={save.isPending}>
            <Power className="me-2 h-4 w-4" />
            {t("settings-sessions.systemGoOnline")}
          </Button>
        ) : (
          <ConfirmDialog
            trigger={
              <Button variant="destructive" disabled={!data || isError || save.isPending}>
                <WifiOff className="me-2 h-4 w-4" />
                {t("settings-sessions.systemGoOffline")}
              </Button>
            }
            title={t("settings-sessions.systemGoOffline")}
            description={t("settings-sessions.systemOfflineDescription")}
            confirmText={t("settings-sessions.systemGoOffline")}
            tone="destructive"
            loading={save.isPending}
            onConfirm={() => save.mutateAsync(true).then(() => undefined)}
          />
        )}
      </CardContent>
    </Card>
  );
}
