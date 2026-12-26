import { useSaveAction } from "@/hooks/use-save-action";
import { RefreshCw, Shield } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSessionsCatalog } from "@/i18n/catalog/settings-sessions";

type RefreshTarget = "regular" | "privileged";

const REFRESH_ENDPOINTS: Record<RefreshTarget, string> = {
  regular: "/api/admin/force-refresh-all",
  privileged: "/api/admin/force-refresh-privileged",
};

export function GlobalForceRefreshCard() {
  const { t } = useModuleTranslation(settingsSessionsCatalog);
  const mutation = useSaveAction({
    mutationFn: async (target: RefreshTarget) => {
      await apiRequest("POST", REFRESH_ENDPOINTS[target], {});
    },
    success: (_data, target) =>
      target === "regular"
        ? t("settings-sessions.regularUsersRefreshRequested")
        : t("settings-sessions.adminOwnerRefreshRequested"),
    onSaved: (_data, target) => {
      if (target === "privileged") {
        window.dispatchEvent(new Event("erp:check-build-info"));
      }
    },
    errorTitle: t("settings-sessions.couldNotForceRefresh"),
  });

  return (
    <Card className="border-border/70" data-testid="card-global-force-refresh">
      <CardContent className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-2">
        <Button
          className="h-10 justify-start"
          variant="outline"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate("regular")}
          data-testid="button-force-refresh-all-users"
        >
          <RefreshCw className="me-2 h-4 w-4" />
          {mutation.isPending && mutation.variables === "regular"
            ? t("settings-sessions.sending")
            : t("settings-sessions.refreshRegularUsers")}
        </Button>
        <Button
          className="h-10 justify-start"
          variant="outline"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate("privileged")}
          data-testid="button-force-refresh-privileged-users"
        >
          <Shield className="me-2 h-4 w-4" />
          {mutation.isPending && mutation.variables === "privileged"
            ? t("settings-sessions.sending")
            : t("settings-sessions.refreshAdminOwnerAccounts")}
        </Button>
      </CardContent>
    </Card>
  );
}
