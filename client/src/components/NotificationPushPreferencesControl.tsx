import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { Switch } from "@/components/ui/switch";
import {
  assertBrowserPushAccount,
  fetchBrowserPush,
  isBrowserPushAccountCurrent,
  useBrowserPushAccount,
  type BrowserPushAccount,
} from "@/lib/browserPushAccount";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";

type Preferences = { muteAll: boolean; muteErp: boolean; muteFactory: boolean };
const CONTROLS = [
  { key: "muteAll", label: "Mute all phone and desktop push" },
  { key: "muteErp", label: "Mute ERP push" },
  { key: "muteFactory", label: "Mute Factory push" },
] as const;

export function NotificationPushPreferencesControl() {
  const { t } = useModuleTranslation(panelsCatalog);
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const account = useBrowserPushAccount();
  const queryClient = useQueryClient();
  const queryKey = companyQueryKey("/api/notifications/push/preferences", companyId, account?.userId);
  const { data, isPending, isError } = useQuery<Preferences>({
    queryKey,
    enabled: !!companyId && !!account,
    queryFn: async () => {
      if (!account) throw new Error("Could not load push preferences");
      const response = await fetchBrowserPush(account, "/api/notifications/push/preferences", {
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Could not load push preferences");
      const preferences = (await response.json()) as Preferences;
      assertBrowserPushAccount(account);
      return preferences;
    },
  });
  const save = useMutation({
    mutationFn: async ({
      account: actionAccount,
      preferences,
    }: {
      account: BrowserPushAccount;
      companyId: number;
      preferences: Preferences;
    }) => {
      const response = await fetchBrowserPush(actionAccount, "/api/notifications/push/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(preferences),
      });
      if (!response.ok) throw new Error("Could not save preferences");
      const saved = (await response.json()) as Preferences;
      assertBrowserPushAccount(actionAccount);
      return saved;
    },
    onSuccess: (preferences, variables) => {
      if (!isBrowserPushAccountCurrent(variables.account)) return;
      queryClient.setQueryData(
        companyQueryKey("/api/notifications/push/preferences", variables.companyId, variables.account.userId),
        preferences
      );
    },
  });

  if (!companyId || !account) return null;
  return (
    <details className="pt-1" data-testid="push-company-preferences">
      <summary className="cursor-pointer text-xs text-muted-foreground">{t("panels.pushPreferences")}</summary>
      <div className="mt-2 space-y-2">
        {isPending && <p className="text-xs text-muted-foreground">{t("panels.loadingPreferences")}</p>}
        {isError && (
          <p role="alert" className="text-xs text-destructive">
            {t("panels.couldNotLoadPush")}
            <ErrorHelpButton />
          </p>
        )}
        {data &&
          CONTROLS.map(({ key, label }) => (
            <div key={key} className="flex items-center justify-between gap-2">
              <label htmlFor={`push-pref-${key}`} className="text-xs">
                {label}
              </label>
              <Switch
                id={`push-pref-${key}`}
                data-testid={`switch-push-${key}`}
                checked={data[key]}
                disabled={save.isPending}
                onCheckedChange={(checked) =>
                  save.mutate({ account, companyId, preferences: { ...data, [key]: checked } })
                }
              />
            </div>
          ))}
        <p className="text-xs text-muted-foreground">{t("panels.mutingAffectsPushAll")}</p>
        {save.isError && (
          <p role="alert" className="text-xs text-destructive">
            {t("panels.couldNotSave")}
            <ErrorHelpButton />
          </p>
        )}
      </div>
    </details>
  );
}
