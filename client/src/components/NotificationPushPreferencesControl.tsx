import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { apiRequest } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { Switch } from "@/components/ui/switch";

type Preferences = { muteAll: boolean; muteErp: boolean; muteFactory: boolean };
const CONTROLS = [
  { key: "muteAll", label: "Mute all phone and desktop push" },
  { key: "muteErp", label: "Mute ERP push" },
  { key: "muteFactory", label: "Mute Factory push" },
] as const;

export function NotificationPushPreferencesControl() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const queryClient = useQueryClient();
  const queryKey = companyQueryKey("/api/notifications/push/preferences", companyId);
  const { data, isPending, isError } = useQuery<Preferences>({
    queryKey,
    enabled: !!companyId,
    queryFn: async () => {
      const response = await fetch("/api/notifications/push/preferences", {
        credentials: "include",
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Could not load push preferences");
      return (await response.json()) as Preferences;
    },
  });
  const save = useMutation({
    mutationFn: async ({ preferences }: { companyId: number; preferences: Preferences }) => {
      const response = await apiRequest("PUT", "/api/notifications/push/preferences", preferences);
      return (await response.json()) as Preferences;
    },
    onSuccess: (preferences, variables) => {
      queryClient.setQueryData(
        companyQueryKey("/api/notifications/push/preferences", variables.companyId),
        preferences
      );
    },
  });

  if (!companyId) return null;
  return (
    <details className="pt-1" data-testid="push-company-preferences">
      <summary className="cursor-pointer text-xs text-muted-foreground">Push preferences for this company</summary>
      <div className="mt-2 space-y-2">
        {isPending && <p className="text-xs text-muted-foreground">Loading preferences…</p>}
        {isError && (
          <p role="alert" className="text-xs text-destructive">
            Could not load push preferences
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
                onCheckedChange={(checked) => save.mutate({ companyId, preferences: { ...data, [key]: checked } })}
              />
            </div>
          ))}
        <p className="text-xs text-muted-foreground">
          Muting affects push on all your devices for this company only. Alerts still appear in the bell inbox.
        </p>
        {save.isError && (
          <p role="alert" className="text-xs text-destructive">
            Could not save preferences
          </p>
        )}
      </div>
    </details>
  );
}
