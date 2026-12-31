import { AlertCircle, ArrowLeftRight, CheckCircle2, Landmark, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { spCatalog } from "@/i18n/catalog/sp";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { formatQuantity } from "@/lib/format/numbers";
import { voidAsync } from "@/lib/voidAsync";
import {
  requestSetupConfirmation,
  IntercompanyReadinessRow,
  type GoldenCoastRoleStatus,
  type GoldenCoastSetupStatus,
} from "../SpSetupPanelParts";
import type { useSpSetupPanelState } from "../useSpSetupPanelState";

type Readiness = {
  status: GoldenCoastSetupStatus | undefined;
  mutation: ReturnType<typeof useSpSetupPanelState>["goldenCoastMutation"];
};

/** Setup of the Golden Coast module: its account roles, the HADI pair and the sale posting policy. */
export function GoldenCoastSetupCards(props: Readiness) {
  return (
    <>
      <AccountingReadinessCard {...props} />
      <PostingPolicyCard />
    </>
  );
}

function AccountingReadinessCard({ status: goldenCoast, mutation }: Readiness) {
  const { t, tNode } = useModuleTranslation(spCatalog);
  const goldenCoastRoles: GoldenCoastRoleStatus[] = goldenCoast?.roles ?? [];
  const phase13 = goldenCoast?.phase13;
  const goldenCoastReady = goldenCoast?.isConfigured === true && phase13?.isConfigured === true;
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <CardTitle className="text-base">{t("sp.goldenCoastAccountingReadiness")}</CardTitle>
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
              <RoleRow key={role.role} role={role} />
            ))}
          </div>
        )}

        {phase13 && <IntercompanyPair phase13={phase13} />}

        <div className="rounded-md bg-muted/40 p-3 text-xs text-muted-foreground space-y-1">
          <p>{t("sp.freshStartContributedInventory")}</p>
          <p>{t("sp.cashFundedInventoryPlus")}</p>
        </div>

        <ProvisionButton ready={goldenCoastReady} parentCompanyId={phase13?.parentCompanyId} mutation={mutation} />
      </CardContent>
    </Card>
  );
}

function ProvisionButton({
  ready,
  parentCompanyId,
  mutation,
}: Pick<Readiness, "mutation"> & { ready: boolean; parentCompanyId: number | undefined }) {
  const { t } = useModuleTranslation(spCatalog);
  const label = ready ? t("sp.reVerifyGoldenCoast") : t("sp.provisionRepairGoldenCoast");
  return (
    <Button
      onClick={voidAsync(async () => {
        const payload = await requestSetupConfirmation(
          ready ? t("sp.reVerifyGoldenCoast2") : t("sp.provisionGoldenCoastAnd"),
          parentCompanyId
        );
        if (payload) mutation.mutate(payload);
      })}
      isLoading={mutation.isPending && label}
      disabled={!parentCompanyId}
      data-testid="button-gc-setup"
    >
      <Landmark className="h-4 w-4 me-2" />
      {label}
    </Button>
  );
}

/** One required account role, with what is wrong with it. */
function RoleRow({ role }: { role: GoldenCoastRoleStatus }) {
  const { t, tNode } = useModuleTranslation(spCatalog);
  return (
    <div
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
                openingBalanceTargetUsd: formatQuantity(role.openingBalanceTargetUsd),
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
  );
}

function IntercompanyPair({ phase13 }: { phase13: NonNullable<GoldenCoastSetupStatus["phase13"]> }) {
  const { t } = useModuleTranslation(spCatalog);
  return (
    <div className="rounded-md border p-3 space-y-2" data-testid="gc-phase13-intercompany-readiness">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium">
          <ArrowLeftRight className="h-4 w-4" /> {t("sp.hadiIntercompanyPair")}
        </div>
        <span className="text-xs text-muted-foreground">{phase13.parentCompanyName}</span>
      </div>
      <IntercompanyReadinessRow account={phase13.goldenCoastAccount} />
      {phase13.hadiAccount ? (
        <IntercompanyReadinessRow account={phase13.hadiAccount} />
      ) : (
        <p className="text-xs text-warning-soft-foreground">{t("sp.hadiReadinessNeedsAuthorization")}</p>
      )}
      <SetupBlockers blockers={phase13.blockers} />
    </div>
  );
}

function PostingPolicyCard() {
  const { t } = useModuleTranslation(spCatalog);
  return (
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
  );
}

function SetupBlockers({ blockers }: { blockers: string[] | undefined }) {
  if (!blockers?.length) return null;
  return <p className="text-xs text-warning-soft-foreground">{blockers.join(" · ")}</p>;
}
