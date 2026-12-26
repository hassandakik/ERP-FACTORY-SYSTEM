import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useState, type Dispatch, type SetStateAction } from "react";
import {
  Building2,
  Eraser,
  Loader2,
  Trash2,
  PieChart,
  Layers3,
  ScanSearch,
  Info,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CleanEmptyAccountsDialog } from "./CleanEmptyAccountsDialog";
import { ResetCompanyDataDialog } from "./SystemMaintenanceDialogs";
import { GroupNetPositionPage } from "./GroupNetPositionPage";
import { OwnerSystemDiagnosticsPanel } from "./SystemDiagnosticsPanel";
import { useLocation } from "wouter";
import { SectionHeading, SystemToolCard, type SystemToolsTabProps, type ToolCard } from "./SystemToolsTabParts";
import { SectionHeading as SharedSectionHeading } from "@/components/ui/section-heading";
import { renderRecoveryDiagnostics } from "./renderRecoveryDiagnostics";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSystemCatalog } from "@/i18n/catalog/settings-system";

/** Entry to the company data reset. */
function ResetCompanyDataCard({
  setIsResetDataDialogOpen,
}: {
  setIsResetDataDialogOpen: Dispatch<SetStateAction<boolean>>;
}) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  return (
    <Card className="group overflow-hidden border-destructive/20 bg-card/80 shadow-xs transition-all hover:-translate-y-0.5 hover:border-destructive/40 hover:shadow-md">
      <CardContent className="flex h-full flex-col p-5 sm:p-6">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
          <Trash2 className="h-5 w-5" />
        </div>
        <div className="mt-4 flex-1">
          <h4 className="text-base font-semibold tracking-tight">{t("settings-system.resetCompanyData2")}</h4>
          <p className="mt-1 text-sm leading-5 text-muted-foreground">{t("settings-system.clearVouchersAndEntries")}</p>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="mt-5 h-10 w-full border-destructive/30 hover:bg-destructive/5"
          onClick={() => setIsResetDataDialogOpen(true)}
        >
          {t("settings-system.resetData")}
        </Button>
      </CardContent>
    </Card>
  );
}

export function SystemToolsTab({ appMode, currentUser, selectedCompany, companies }: SystemToolsTabProps) {
  const { t, tNode } = useModuleTranslation(settingsSystemCatalog);
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const isDev = hasRolePermission(currentUser?.role, "system.developer");
  const isFactory = appMode === "factory";
  const isProperties = appMode === "properties";

  const [isResetDataDialogOpen, setIsResetDataDialogOpen] = useState(false);
  const [emptyAccountsOpen, setEmptyAccountsOpen] = useState(false);
  const [groupNetPositionOpen, setGroupNetPositionOpen] = useState(false);
  const { data: parentCompanyData } = useQuery<{ parentCompanyId: number | null }>({
    queryKey: ["/api/system/parent-company"],
    // This setting is rendered only in the Developer-only section below.
    enabled: isDev,
  });

  const setParentCompanyMutation = useMutation({
    mutationFn: async (parentCompanyId: number | null) =>
      apiRequest("POST", "/api/system/parent-company", { parentCompanyId }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/system/parent-company"] });
      toast({ title: t("settings-system.saved"), description: t("settings-system.parentCompanyUpdated") });
    },
    onError: () => {
      toast({
        title: t("settings-system.updateFailed"),
        description: t("settings-system.failedToUpdateParent"),
        variant: "destructive",
      });
    },
  });

  const netPositionPath = isFactory
    ? "/factory/net-position-details"
    : isProperties
      ? "/properties/net-position-details"
      : "/net-position-details";

  if (groupNetPositionOpen && !isFactory && !isProperties) {
    return <GroupNetPositionPage onBack={() => setGroupNetPositionOpen(false)} />;
  }

  const cards: ToolCard[] = [
    {
      category: t("settings-system.recovery"),
      categoryColor: "bg-destructive-soft text-destructive-soft-foreground",
      icon: <Trash2 className="h-6 w-6 text-destructive-soft-foreground" />,
      iconBg: "bg-destructive-soft",
      title: t("settings-system.deletedItems"),
      description: t("settings-system.restoreDeletedRecordsOr"),
      actionLabel: t("settings-system.open"),
      onAction: () =>
        navigate(isFactory ? "/factory/deleted-items" : isProperties ? "/properties/deleted-items" : "/deleted-items"),
      testId: "card-deleted-items",
    },
    {
      category: t("settings-system.diagnostics"),
      categoryColor: "bg-warning-soft text-warning-soft-foreground",
      icon: <ScanSearch className="h-6 w-6 text-warning-soft-foreground" />,
      iconBg: "bg-warning-soft",
      title: t("settings-system.importCycleDiagnostics"),
      description: t("settings-system.detectImbalanceIssuesAnd"),
      actionLabel: t("settings-system.runCheck"),
      onAction: () => navigate("/import-cycle-diagnostics"),
      testId: "card-import-cycle",
    },
    {
      category: t("settings-system.financials"),
      categoryColor: "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300",
      icon: <PieChart className="h-6 w-6 text-violet-500" />,
      iconBg: "bg-violet-500/10",
      title: t("settings-system.netPositionDetails"),
      description: t("settings-system.viewIncomeExpensesAnd"),
      actionLabel: t("settings-system.viewDetails"),
      onAction: () => navigate(netPositionPath),
      testId: "card-net-position",
    },
    ...(!isFactory && !isProperties
      ? [
          {
            category: t("settings-system.financials"),
            categoryColor: "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
            icon: <Layers3 className="h-6 w-6 text-blue-500" />,
            iconBg: "bg-blue-500/10",
            title: t("settings-system.groupNetPosition"),
            description: t("settings-system.combineWhatWeHave"),
            actionLabel: t("settings-system.viewGroup"),
            onAction: () => setGroupNetPositionOpen(true),
            testId: "card-group-net-position",
          } satisfies ToolCard,
        ]
      : []),
  ];
  const visibleCards = cards.filter((card) => isDev || !card.devOnly);
  const renderSharedSectionHeading = () => (
    <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
      <div className="space-y-4">
        <MaintenanceHeading />
        <div>
          <SharedSectionHeading>{t("settings-system.systemTools")}</SharedSectionHeading>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            {tNode("settings-system.recoveryDiagnosticsAndFinancia", {
              name: (
                <span className="font-medium text-foreground">
                  {selectedCompany?.name || t("settings-system.theCurrentCompany")}
                </span>
              ),
            })}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="h-4 w-4 text-success-soft-foreground" />
          {t("settings-system.accessAndActionsAre")}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-3 sm:min-w-[330px]">
        <div className="rounded-xl border border-border/60 bg-background/70 p-3">
          <p className="text-2xl font-semibold tabular-nums">{visibleCards.length}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t("settings-system.tools")}</p>
        </div>
        <div className="rounded-xl border border-border/60 bg-background/70 p-3">
          <p className="text-2xl font-semibold">
            {isDev ? t("settings-system.developer") : t("settings-system.admin")}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{t("settings-system.access")}</p>
        </div>
        <div className="rounded-xl border border-border/60 bg-background/70 p-3">
          <p className="text-2xl font-semibold">
            {isFactory ? t("settings-system.factory") : isProperties ? t("settings-system.properties") : "ERP"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{t("settings-system.workspace")}</p>
        </div>
      </div>
    </div>
  );
  return (
    <div className="space-y-8">
      <header className="relative overflow-hidden rounded-2xl border border-primary/15 bg-card p-5 shadow-xs sm:p-6">
        <div className="pointer-events-none absolute -end-16 -top-20 h-48 w-48 rounded-full bg-primary/10 blur-3xl" />
        {renderSharedSectionHeading()}
      </header>

      <div className="flex items-start gap-3 rounded-xl border border-warning-soft-border bg-warning-soft px-4 py-3 text-sm text-muted-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-warning-soft-foreground" />
        <span>{t("settings-system.theseToolsCanAffect")}</span>
      </div>

      <OwnerSystemDiagnosticsPanel role={currentUser?.role} companyId={selectedCompany?.id} />
      <section className="space-y-4">
        {renderRecoveryDiagnostics()}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-4">
          {visibleCards.map((card) => (
            <SystemToolCard key={card.testId} card={card} />
          ))}
        </div>
      </section>

      {isDev && (
        <section className="space-y-4">
          <SectionHeading
            icon={Building2}
            eyebrow={t("settings-system.configuration")}
            title={t("settings-system.globalSettings")}
            description={t("settings-system.keepCrossCompanyReporting")}
          />
          <Card className="overflow-hidden border-border/70 bg-card/80 shadow-xs">
            <CardContent className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="text-sm font-semibold tracking-tight">{t("settings-system.masterParentCompany")}</h4>
                  <p className="mt-1 max-w-xl text-sm leading-5 text-muted-foreground">
                    {t("settings-system.thePrimaryCompanyUsed")}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 sm:min-w-[280px]">
                <Select
                  value={parentCompanyData?.parentCompanyId?.toString() || "none"}
                  onValueChange={(val) => setParentCompanyMutation.mutate(val === "none" ? null : parseInt(val))}
                >
                  <SelectTrigger
                    aria-label={t("settings-system.masterParentCompany")}
                    className="w-full"
                    data-testid="select-parent-company"
                  >
                    <SelectValue placeholder={t("settings-system.noParentCompanySet")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t("settings-system.noneDisabled")}</SelectItem>
                    {companies.map((c) => (
                      <SelectItem key={c.id} value={c.id.toString()}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {setParentCompanyMutation.isPending && <Loader2 className="h-4 w-4 shrink-0 animate-spin" />}
              </div>
            </CardContent>
          </Card>
        </section>
      )}

      {isDev && (
        <section className="space-y-4">
          <SectionHeading
            icon={Wrench}
            eyebrow={t("settings-system.developerOnly")}
            title={t("settings-system.advancedMaintenance")}
            description={t("settings-system.highImpactMaintenanceActions")}
          />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <ResetCompanyDataCard setIsResetDataDialogOpen={setIsResetDataDialogOpen} />

            <Card className="group overflow-hidden border-border/70 bg-card/80 shadow-xs transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md">
              <CardContent className="flex h-full flex-col p-5 sm:p-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Eraser className="h-5 w-5" />
                </div>
                <div className="mt-4 flex-1">
                  <h4 className="text-base font-semibold tracking-tight">{t("settings-system.cleanEmptyAccounts2")}</h4>
                  <p className="mt-1 text-sm leading-5 text-muted-foreground">
                    {t("settings-system.reviewAndRemoveLedger")}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-5 h-10 w-full"
                  onClick={() => setEmptyAccountsOpen(true)}
                >
                  {t("settings-system.cleanAccounts")}
                </Button>
              </CardContent>
            </Card>
          </div>
        </section>
      )}

      <ResetCompanyDataDialog
        open={isResetDataDialogOpen}
        onOpenChange={setIsResetDataDialogOpen}
        companies={companies}
      />
      <CleanEmptyAccountsDialog
        open={emptyAccountsOpen}
        onOpenChange={setEmptyAccountsOpen}
        companyId={selectedCompany?.id}
      />
    </div>
  );
}

function MaintenanceHeading() {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs">
        <Wrench className="h-5 w-5" />
      </div>
      <Badge variant="secondary" className="rounded-full px-3 py-1 text-xs">
        {t("settings-system.adminTools")}
      </Badge>
    </div>
  );
}
