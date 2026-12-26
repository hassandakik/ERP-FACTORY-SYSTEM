import { ErrorText } from "@/components/error-help/ErrorText";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { factoryApiRequest } from "@/lib/factoryApi";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { NonBalePriorityManager } from "./NonBalePriorityManager";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";
import { saveErrorToast } from "@/lib/saveErrorToast";

const URL = "/api/factory/automatic-priority-mode";

type ModeResponse = {
  enabled: boolean;
  canEdit: boolean;
  changed?: boolean;
};

/**
 * Operational feature flag, deliberately independent of the "Enable All" and
 * "Save Settings" controls. Existing allocations survive switching it OFF.
 */
export function AutomaticPriorityPrintingCard() {
  const { t } = useModuleTranslation(factorySetupCatalog);
  const queryClient = useQueryClient();
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const companyId = selectedCompany?.id ?? null;
  const queryKey = companyQueryKey(URL, companyId);
  const { data, isPending, isError, refetch } = useQuery<ModeResponse>({
    queryKey,
    queryFn: async () => {
      const response = await factoryApiRequest("GET", URL);
      return response.json();
    },
    enabled: companyId !== null,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  const mutation = useMutation({
    mutationFn: async (enabled: boolean): Promise<ModeResponse> => {
      const response = await factoryApiRequest("PUT", URL, { enabled });
      return response.json();
    },
    onSuccess: (updated) => {
      // Never locally flip the switch before the server confirms the commit.
      queryClient.setQueryData(queryKey, (previous: ModeResponse | undefined) =>
        previous ? { ...previous, enabled: updated.enabled } : updated
      );
      void queryClient.invalidateQueries({ queryKey: [URL] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.settings.path] });
      toast({
        title: updated.enabled
          ? t("factory-setup.automaticPriorityPrintingEnabl")
          : t("factory-setup.automaticPriorityPrintingDisab"),
      });
    },
    onError: saveErrorToast(toast, { title: t("factory-setup.couldNotChangeAutomatic") }),
  });

  const canEdit = data?.canEdit === true;
  const isDisabled = companyId === null || isPending || isError || mutation.isPending || !canEdit;
  const enabled = data?.enabled === true;
  const renderButton = () =>
    isError ? (
      <ErrorText className="flex items-center justify-between gap-2 text-sm text-destructive" role="alert">
        <span>{t("factory-setup.unableToReadThe")}</span>
        <Button variant="outline" size="sm" onClick={() => void refetch()}>
          {t("factory-setup.retry")}
        </Button>
      </ErrorText>
    ) : isPending || !companyId ? (
      <p className="text-xs text-muted-foreground">{t("factory-setup.loadingCompanySetting")}</p>
    ) : !canEdit ? (
      <p className="text-xs text-muted-foreground">{t("factory-setup.onlyAdminOrDeveloper")}</p>
    ) : (
      <p className="text-xs text-muted-foreground" data-testid="automatic-priority-mode-status">
        {enabled ? t("factory-setup.onFutureEligiblePrints") : t("factory-setup.offCurrentPrintingAnd")}
      </p>
    );
  return (
    <Card data-testid="automatic-priority-mode-card">
      <CardHeader>
        <CardTitle>{t("factory-setup.automaticPriorityPrintingLoadi")}</CardTitle>
        <CardDescription>{t("factory-setup.whenOnEligibleNew")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <NonBalePriorityManager />
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="automatic-priority-mode" className="cursor-pointer">
            {t("factory-setup.automaticLoadingOnPrinting")}
          </Label>
          <Switch
            id="automatic-priority-mode"
            data-testid="switch-automatic-priority-mode"
            aria-label={t("factory-setup.automaticPriorityPrintingAnd")}
            checked={enabled}
            disabled={isDisabled}
            onCheckedChange={(nextEnabled) => mutation.mutate(nextEnabled)}
          />
        </div>
        {renderButton()}
      </CardContent>
    </Card>
  );
}
