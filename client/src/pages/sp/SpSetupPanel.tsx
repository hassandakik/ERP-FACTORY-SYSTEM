import { ErrorState } from "@/components/ui/page-state";
import { renderMissingLinks, renderAccountStatus, countSetupIssues } from "./spSetupStatus";

import { releaseDebtEnglish } from "@/i18n/finalCloseoutTranslations";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, AlertCircle, Loader2, Zap, ShieldCheck, Landmark, ArrowLeftRight } from "lucide-react";
import { requestSetupConfirmation, IntercompanyReadinessRow, type GoldenCoastRoleStatus } from "./SpSetupPanelParts";
import { useSpSetupPanelState } from "./useSpSetupPanelState";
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
  const goldenCoastRoles: GoldenCoastRoleStatus[] = goldenCoast?.roles ?? [];
  const phase13 = goldenCoast?.phase13;
  const goldenCoastReady = goldenCoast?.isConfigured === true && phase13?.isConfigured === true;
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

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <CardTitle className="text-base">{releaseDebtEnglish("Golden Coast Accounting Readiness")}</CardTitle>
              <CardDescription className="text-xs mt-1">
                {tNode("sp.ofBalanceSheetRoles", {
                  configuredRoleCount: goldenCoast?.configuredRoleCount ?? 0,
                  requiredRoleCount: goldenCoast?.requiredRoleCount ?? 0,
                })}
              </CardDescription>
            </div>
            {goldenCoastReady ? (
              <Badge variant="success">
                <CheckCircle2 className="h-3 w-3 me-1" /> {t("sp.ready")}
              </Badge>
            ) : (
              <Badge variant="warning">
                <AlertCircle className="h-3 w-3 me-1" /> {t("sp.actionNeeded")}
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {goldenCoastRoles.length > 0 && (
            <div className="grid gap-1.5">
              {goldenCoastRoles.map((role) => (
                <div
                  key={role.role}
                  className="flex items-start justify-between gap-3 text-sm py-1.5 border-b border-border/40 last:border-0"
                  data-testid={`row-gc-role-${role.role}`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {role.status === "ok" ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-success-soft-foreground shrink-0" />
                      ) : (
                        <AlertCircle className="h-3.5 w-3.5 text-warning-soft-foreground shrink-0" />
                      )}
                      <span className="font-medium">{role.name ?? role.expectedName}</span>
                      <span className="font-mono text-xs text-muted-foreground">{role.code ?? t("sp.notCreated")}</span>
                      {role.openingBalanceTargetUsd && (
                        <Badge variant="secondary" className="text-xs py-0">
                          {tNode("sp.opening", {
                            openingBalanceTargetUsd: Number(role.openingBalanceTargetUsd).toLocaleString(),
                          })}
                        </Badge>
                      )}
                      {role.ownershipSharePct && (
                        <Badge variant="secondary" className="text-xs py-0">
                          {tNode("sp.share", { ownershipSharePct: role.ownershipSharePct })}
                        </Badge>
                      )}
                    </div>
                    {role.issues?.length > 0 && (
                      <p className="text-xs text-warning-soft-foreground mt-0.5">{role.issues.join(" · ")}</p>
                    )}
                    {role.warnings?.length > 0 && (
                      <p className="text-xs text-muted-foreground mt-0.5">{role.warnings.join(" · ")}</p>
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground whitespace-nowrap">
                    {role.accountType ?? role.expectedAccountType}
                  </span>
                </div>
              ))}
            </div>
          )}

          {phase13 && (
            <div className="rounded-md border p-3 space-y-2" data-testid="gc-phase13-intercompany-readiness">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <ArrowLeftRight className="h-4 w-4" /> {releaseDebtEnglish("HADI intercompany pair")}
                </div>
                <span className="text-xs text-muted-foreground">{phase13.parentCompanyName}</span>
              </div>
              <IntercompanyReadinessRow account={phase13.goldenCoastAccount} />
              {phase13.hadiAccount ? (
                <IntercompanyReadinessRow account={phase13.hadiAccount} />
              ) : (
                <p className="text-xs text-warning-soft-foreground">
                  {releaseDebtEnglish(
                    "HADI-side readiness needs parent-company authorization. Re-run Golden Coast setup to verify and repair it."
                  )}
                </p>
              )}
              <SetupBlockers blockers={phase13.blockers} />
            </div>
          )}

          <div className="rounded-md bg-muted/40 p-3 text-xs text-muted-foreground space-y-1">
            <p>{t("sp.freshStartContributedInventory")}</p>
            <p>{t("sp.cashFundedInventoryPlus")}</p>
          </div>

          <Button
            onClick={voidAsync(async () => {
              const payload = await requestSetupConfirmation(
                goldenCoastReady ? t("sp.reVerifyGoldenCoast2") : t("sp.provisionGoldenCoastAnd"),
                phase13?.parentCompanyId
              );
              if (payload) goldenCoastMutation.mutate(payload);
            })}
            disabled={goldenCoastMutation.isPending || !phase13?.parentCompanyId}
            data-testid="button-gc-setup"
          >
            {goldenCoastMutation.isPending ? (
              <Loader2 className="h-4 w-4 me-2 animate-spin" />
            ) : (
              <Landmark className="h-4 w-4 me-2" />
            )}
            {goldenCoastReady ? t("sp.reVerifyGoldenCoast") : t("sp.provisionRepairGoldenCoast")}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <CardTitle className="text-base">{t("sp.spPosAccountingPolicy")}</CardTitle>
              <CardDescription className="text-xs mt-1">{t("sp.theDedicatedSupplierPartner")}</CardDescription>
            </div>
            <Badge variant="success">
              <ShieldCheck className="h-3 w-3 me-1" /> {t("sp.automatic")}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="rounded-md bg-muted/40 p-3 text-sm space-y-1">
            <p>
              <span className="font-medium">{t("sp.drCashBank")}</span> {t("sp.fullCustomerPayment")}
            </p>
            <p>
              <span className="font-medium">{t("sp.crGcSalesCash")}</span> {t("sp.formerlySupplierCashPayable")}
            </p>
          </div>
          <p className="text-xs text-muted-foreground">{t("sp.costOfGoodsAnd")}</p>
        </CardContent>
      </Card>
    </div>
  );
}

function SetupBlockers({ blockers }: { blockers: string[] | undefined }) {
  if (!blockers?.length) return null;
  return <p className="text-xs text-warning-soft-foreground">{blockers.join(" · ")}</p>;
}
