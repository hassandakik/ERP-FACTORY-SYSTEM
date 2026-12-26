import { useMutation, useQuery } from "@tanstack/react-query";
import { FileSpreadsheet } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { REPORT_BUILDER_USE_PERMISSION } from "@shared/reportBuilder/pilotRoles";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog, settingsUsersText } from "@/i18n/catalog/settings-users";
import { saveErrorToast } from "@/lib/saveErrorToast";

interface Props {
  userId: string;
  companyId: number;
}

interface SecurityPermissionsResponse {
  userId: string;
  companyId: number;
  permissions: string[];
}

/** Turns the Report Builder on or off for one user in the selected company. The
 * server also requires the REPORT_BUILDER_ENABLED master switch and an
 * unrestricted Admin or Developer role. */
export function ReportBuilderAccessToggle({ userId, companyId }: Props) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  const { toast } = useToast();
  const endpoint = `/api/admin/users/${userId}/security-permissions`;
  const queryKey = [endpoint, companyId] as const;

  const { data, isLoading, isError } = useQuery<SecurityPermissionsResponse>({
    queryKey,
    queryFn: async () => {
      const res = await fetch(endpoint, { credentials: "include" });
      if (!res.ok) throw new Error(settingsUsersText("settings-users.couldNotLoadPermissions"));
      return res.json();
    },
    staleTime: 30_000,
    retry: false,
  });
  // A response without a permissions array (an older server, a proxy error page
  // parsed as JSON, or a test double) is treated as "not loaded", never as a crash.
  const permissions = Array.isArray(data?.permissions) ? data.permissions : null;

  const mutation = useMutation({
    mutationFn: async (enabled: boolean) => {
      if (!data || !permissions) throw new Error(settingsUsersText("settings-users.permissionsAreStillLoading"));
      if (data.companyId !== companyId) throw new Error(settingsUsersText("settings-users.switchToThisCompany2"));
      const next = new Set(permissions);
      if (enabled) next.add(REPORT_BUILDER_USE_PERMISSION);
      else next.delete(REPORT_BUILDER_USE_PERMISSION);
      const res = await apiRequest("PUT", endpoint, { permissions: Array.from(next).sort() });
      return res.json() as Promise<SecurityPermissionsResponse>;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKey, updated);
      toast({
        title: updated.permissions?.includes(REPORT_BUILDER_USE_PERMISSION)
          ? t("settings-users.reportBuilderTurnedOn")
          : t("settings-users.reportBuilderTurnedOff"),
      });
    },
    onError: saveErrorToast(toast, { title: t("settings-users.couldNotUpdateReport") }),
  });

  if (isError) {
    return (
      <div className="rounded-md border px-3 py-2 text-xs text-muted-foreground">
        {t("settings-users.reportBuilderAccessCould")}
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-md border bg-muted/20 px-3 py-2.5">
      <div className="flex items-start gap-2 min-w-0">
        <FileSpreadsheet className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <p className="text-sm font-medium">{t("settings-users.reportBuilderAccess")}</p>
          <p className="text-xs text-muted-foreground">{t("settings-users.allowThisUserTo2")}</p>
        </div>
      </div>
      <Switch
        checked={permissions?.includes(REPORT_BUILDER_USE_PERMISSION) === true}
        onCheckedChange={(checked) => mutation.mutate(checked)}
        disabled={isLoading || !permissions || mutation.isPending}
        aria-label={t("settings-users.reportBuilderAccess")}
        data-testid={`switch-report-builder-access-${userId}-${companyId}`}
      />
    </div>
  );
}
