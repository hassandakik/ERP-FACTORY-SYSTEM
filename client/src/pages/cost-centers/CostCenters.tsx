import { ErrorText } from "@/components/error-help/ErrorText";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Plus, Pencil, Archive, RefreshCw, ChevronRight } from "lucide-react";
import type { CostCenter } from "@/api/costCentersApi";
import { CostCenterAutomationRules } from "@/components/financial/CostCenterAutomationRules";
import { CostCenterReports } from "@/components/financial/CostCenterReports";
import { CostCenterReleaseReadiness } from "@/components/financial/CostCenterReleaseReadiness";
import { CostCenterHistorical } from "@/components/financial/CostCenterHistorical";
import { confirmAction } from "@/components/ConfirmHost";
import { errorMessage } from "./CostCentersHelpers";
import { useCostCentersState } from "./useCostCentersState";
import { CostCenterDialog } from "./CostCenterDialog";
import { CostCentersCard } from "./CostCentersCard";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { costCentersCatalog } from "@/i18n/catalog/cost-centers";

export default function CostCenters() {
  const { t, tNode } = useModuleTranslation(costCentersCatalog);
  const {
    isFactory,
    baseUrl,
    navigate,
    canWrite,
    setIncludeArchived,
    includeArchived,
    filter,
    setFilter,
    selectedId,
    setSelectedId,
    editingId,
    activityPager,
    hasMoreActivity,
    activityFrom,
    setActivityFrom,
    activityTo,
    setActivityTo,
    dialogOpen,
    setDialogOpen,
    form,
    refetch,
    isError,
    error,
    isLoading,
    centers,
    rows,
    selected,
    balance,
    loadingBalance,
    loadingActivity,
    activity,
    save,
    archive,
    edit,
  } = useCostCentersState();
  async function handleArchive(center: CostCenter) {
    const confirmed = await confirmAction({
      title: t("cost-centers.archiveThisCostCenter"),
      description: t("cost-centers.existingAllocationsWillRemain"),
      details: [{ label: t("cost-centers.costCenter"), value: center.name }],
      confirmText: t("cost-centers.archive"),
      tone: "warning",
    });
    if (!confirmed) return;
    archive.mutate(center.id);
  }
  return (
    <div className="space-y-4 p-3 sm:p-5">
      <PageHeader
        title={t("cost-centers.costCenters")}
        subtitle={t("cost-centers.analyticalExpenseTrackingSepar")}
        onBack={() => navigate(isFactory ? "/factory/accounts" : "/accounts")}
      />
      <div className="flex flex-wrap items-center gap-2 justify-between">
        <div className="flex flex-wrap gap-2 items-center">
          <SearchField
            aria-label={t("cost-centers.searchCostCenters")}
            placeholder={t("cost-centers.searchNameCode")}
            value={filter}
            onValueChange={setFilter}
            wrapperClassName="w-full sm:w-64"
          />
          <Button variant="outline" size="sm" onClick={() => setIncludeArchived((v) => !v)}>
            {includeArchived ? t("cost-centers.hideArchived") : t("cost-centers.showArchived")}
          </Button>
          <Button variant="ghost" size="icon" title={t("cost-centers.refresh")} onClick={() => void refetch()}>
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
        {canWrite && (
          <Button onClick={() => edit()} data-testid="create-cost-center">
            <Plus className="w-4 h-4 me-2" /> {t("cost-centers.addCostCenter")}
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{t("cost-centers.costCentersGroup")}</p>
      {isError && (
        <ErrorText role="alert" className="text-destructive text-sm">
          {tNode("cost-centers.couldNotLoadCost", { errorMessage: errorMessage(error) })}
        </ErrorText>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t("cost-centers.costCenterDirectory")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            {isLoading && <p className="text-sm text-muted-foreground">{t("cost-centers.loadingCostCenters")}</p>}
            {!isLoading && rows.length === 0 && !isError && (
              <p className="text-sm text-muted-foreground p-6 text-center">{t("cost-centers.noMatchingCenters")}</p>
            )}
            {rows.map(({ center, depth }) => (
              <div
                key={center.id}
                className={
                  "flex flex-wrap items-center gap-1 rounded-md border p-2 " +
                  (selectedId === center.id ? "border-primary bg-muted/40" : "")
                }
              >
                <button
                  type="button"
                  className="text-start flex-1 min-w-0 flex items-center gap-2"
                  onClick={() => {
                    setSelectedId(center.id);
                  }}
                  aria-label={t("cost-centers.viewName", { name: center.name })}
                >
                  <span style={{ marginLeft: Math.min(depth, 4) * 12 }} className="shrink-0">
                    <ChevronRight className="h-3 w-3 text-muted-foreground rtl:-scale-x-100" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium break-words">{center.name}</span>
                    <span className="block text-xs text-muted-foreground">{center.code}</span>
                  </span>
                </button>
                {!center.active && <Badge variant="secondary">{t("cost-centers.archived")}</Badge>}
                {canWrite && (
                  <CenterActions
                    center={center}
                    archiving={archive.isPending}
                    onEdit={() => edit(center)}
                    onArchive={voidAsync(() => handleArchive(center))}
                  />
                )}
              </div>
            ))}
          </CardContent>
        </Card>
        <CostCentersCard
          activity={activity}
          activityFrom={activityFrom}
          activityPager={activityPager}
          hasMoreActivity={hasMoreActivity}
          activityTo={activityTo}
          balance={balance}
          isFactory={isFactory}
          loadingActivity={loadingActivity}
          loadingBalance={loadingBalance}
          navigate={navigate}
          selected={selected}
          setActivityFrom={setActivityFrom}
          setActivityTo={setActivityTo}
        />
      </div>
      <CostCenterReleaseReadiness baseUrl={baseUrl} />
      <CostCenterReports baseUrl={baseUrl} centers={centers} />
      <CostCenterHistorical baseUrl={baseUrl} centers={centers} />
      <CostCenterAutomationRules baseUrl={baseUrl} centers={centers} />
      <CostCenterDialog
        form={form}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editingId={editingId}
        centers={centers}
        save={save}
      />
    </div>
  );
}

function CenterActions({
  center,
  archiving,
  onEdit,
  onArchive,
}: {
  center: CostCenter;
  archiving: boolean;
  onEdit: () => void;
  onArchive: () => void;
}) {
  const { t } = useModuleTranslation(costCentersCatalog);
  return (
    <>
      <Button variant="ghost" size="icon" title={t("cost-centers.editName", { name: center.name })} onClick={onEdit}>
        <Pencil className="h-4 w-4" />
      </Button>
      {center.active && (
        <Button
          variant="ghost"
          size="icon"
          title={t("cost-centers.archiveName", { name: center.name })}
          onClick={onArchive}
          disabled={archiving}
        >
          <Archive className="h-4 w-4" />
        </Button>
      )}
    </>
  );
}
