import { ErrorState } from "@/components/ui/page-state";
import { renderMissingLinks, renderAccountStatus, countSetupIssues } from "./spSetupStatus";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, AlertCircle, Loader2, Zap } from "lucide-react";
import { requestSetupConfirmation } from "./SpSetupPanelParts";
import { useSpSetupPanelState } from "./useSpSetupPanelState";
import { GoldenCoastSetupCards } from "./golden-coast/GoldenCoastSetupCards";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { spCatalog } from "@/i18n/catalog/sp";

/** Never offer "Initialize Setup" on a company whose current setup could not be read. */
export default function SpSetupPanel() {
  const { t } = useModuleTranslation(spCatalog);
  const state = useSpSetupPanelState();
  if (state.isSpStatusLoading || state.isGoldenCoastStatusLoading) {
    return (
      <div className="flex items-center justify-center h-48">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (state.isStatusError) {
    return <ErrorState onAction={() => void state.refetchStatus()} actionLabel={t("sp.tryAgain")} className="py-16" />;
  }
  return <SpSetupCards {...state} />;
}

function SpSetupCards({
  hasGoldenCoast,
  status,
  goldenCoastBase,
  goldenCoastScoped,
  setupMutation,
  goldenCoastMutation,
}: ReturnType<typeof useSpSetupPanelState>) {
  const { t, tNode } = useModuleTranslation(spCatalog);
  const { requiredAccountCount, supplierLinkGapCount, goldenCoast } = countSetupIssues(
    status,
    goldenCoastScoped,
    goldenCoastBase
  );
  const renderCardDescription = () => (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <CardTitle className="text-base">{t("sp.chartOfAccounts")}</CardTitle>
            <CardDescription className="text-xs mt-1">
              {tNode("sp.accountsRequiredForThe", { requiredAccountCount })}
            </CardDescription>
          </div>
          {status?.isConfigured ? (
            <Badge variant="success">
              <CheckCircle2 className="h-3 w-3 me-1" /> {t("sp.configured")}
            </Badge>
          ) : (
            <Badge variant="warning">
              <AlertCircle className="h-3 w-3 me-1" /> {t("sp.notSetUp")}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {renderAccountStatus(status)}

        {status?.locations && status.locations.length > 0 && (
          <div className="text-sm">
            <span className="text-muted-foreground">{t("sp.warehouse")} </span>
            <span className="font-medium">{status.locations[0].name}</span>
          </div>
        )}

        {status?.bankAccounts?.length === 0 && (
          <div className="flex items-start gap-2 text-sm text-warning-soft-foreground bg-warning-soft rounded-md p-3">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{t("sp.noBankAccountsFound")}</span>
          </div>
        )}

        {renderMissingLinks(supplierLinkGapCount)}

        <Button
          onClick={voidAsync(async () => {
            const payload = await requestSetupConfirmation(
              status?.isConfigured ? t("sp.repairAndReRun") : t("sp.initializeSupplierPartnerSetup")
            );
            if (payload) setupMutation.mutate(payload);
          })}
          disabled={setupMutation.isPending}
          data-testid="button-sp-setup"
        >
          {setupMutation.isPending ? (
            <Loader2 className="h-4 w-4 me-2 animate-spin" />
          ) : (
            <Zap className="h-4 w-4 me-2" />
          )}
          {status?.isConfigured ? t("sp.repairReRunSetup") : t("sp.initializeSetup")}
        </Button>
      </CardContent>
    </Card>
  );
  return (
    <div className="max-w-2xl space-y-6">
      {renderCardDescription()}
      {hasGoldenCoast && <GoldenCoastSetupCards status={goldenCoast} mutation={goldenCoastMutation} />}
    </div>
  );
}
