import { formatFixed } from "@/lib/format";
import { ErrorState } from "@/components/ui/page-state";
import { Plus, Gift } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { AddWorkerBonusDialog, DeleteWorkerBonusDialog, PayWorkerBonusDialog } from "./FactoryWorkerBonusDialogs";
import { useFactoryWorkerBonusesTabState } from "./useFactoryWorkerBonusesTabState";
import { FactoryWorkerBonusesTabContent } from "./FactoryWorkerBonusesTabContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText } from "@/i18n/catalog/factory-staff";

export default function FactoryWorkerBonusesTab() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const {
    bonusesFailed,
    reloadBonuses,
    AdminDialog,
    addMutation,
    addOpen,
    bonuses,
    cashAccounts,
    deleteConfirm,
    deleteMutation,
    isLoading,
    payMutation,
    payOpen,
    pendingTotal,
    recordChanges,
    setAddOpen,
    setDeleteConfirm,
    setPayOpen,
    setStatusFilter,
    setWorkerFilter,
    statusFilter,
    workerFilter,
    workers,
    wrapAdminAction,
  } = useFactoryWorkerBonusesTabState();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-end justify-between">
        <WorkerBonusFilters
          workerFilter={workerFilter}
          setWorkerFilter={setWorkerFilter}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          workers={workers}
        />
        <div className="flex flex-wrap items-center gap-2">
          <WorkerBonusesSection bonuses={bonuses} />
          {recordChanges.canCreate("POST", "/api/factory/worker-bonuses") && (
            <Button onClick={() => setAddOpen(true)} data-testid="button-add-worker-bonus">
              <Plus className="h-4 w-4 me-2" /> {t("factory-staff.addBonus")}
            </Button>
          )}
        </div>
      </div>

      {!isLoading && <PendingBonuses total={pendingTotal} />}

      {isLoading ? (
        <div className="space-y-2">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : bonusesFailed ? (
        <ErrorState onAction={() => void reloadBonuses()} actionLabel={t("factory-staff.tryAgain")} />
      ) : bonuses.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            <Gift className="h-10 w-10 mx-auto mb-3 opacity-40" />
            <p>{t("factory-staff.noBonusesRecorded")}</p>
          </CardContent>
        </Card>
      ) : (
        <FactoryWorkerBonusesTabContent
          bonuses={bonuses}
          recordChanges={recordChanges}
          setDeleteConfirm={setDeleteConfirm}
          setPayOpen={setPayOpen}
        />
      )}

      <AddWorkerBonusDialog
        addMutation={addMutation}
        addOpen={addOpen}
        setAddOpen={setAddOpen}
        workers={workers}
        wrapAdminAction={wrapAdminAction}
      />
      <PayWorkerBonusDialog
        cashAccounts={cashAccounts}
        payMutation={payMutation}
        payOpen={payOpen}
        setPayOpen={setPayOpen}
        wrapAdminAction={wrapAdminAction}
      />

      <DeleteWorkerBonusDialog
        deleteConfirm={deleteConfirm}
        deleteMutation={deleteMutation}
        setDeleteConfirm={setDeleteConfirm}
        wrapAdminAction={wrapAdminAction}
      />
      {AdminDialog}
    </div>
  );
}

/** The worker and status filters; each select is named by its visible caption. */
function WorkerBonusFilters({
  workerFilter,
  setWorkerFilter,
  statusFilter,
  setStatusFilter,
  workers,
}: Pick<
  ReturnType<typeof useFactoryWorkerBonusesTabState>,
  "workerFilter" | "setWorkerFilter" | "statusFilter" | "setStatusFilter" | "workers"
>) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="flex flex-wrap gap-3 items-end">
      <div>
        <Label id="worker-bonuses-worker-filter" className="text-xs text-muted-foreground mb-1 block">
          {t("factory-staff.worker")}
        </Label>
        <Select value={workerFilter} onValueChange={setWorkerFilter}>
          <SelectTrigger
            className="w-44"
            data-testid="select-worker-filter"
            aria-labelledby="worker-bonuses-worker-filter"
          >
            <SelectValue placeholder={t("factory-staff.allWorkers")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("factory-staff.allWorkers2")}</SelectItem>
            {workers.map((w) => (
              <SelectItem key={w.id} value={String(w.id)}>
                {w.fullName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label id="worker-bonuses-status-filter" className="text-xs text-muted-foreground mb-1 block">
          {t("factory-staff.status")}
        </Label>
        <Select
          value={statusFilter}
          onValueChange={(v) => setStatusFilter(v as React.SetStateAction<"all" | "pending" | "paid">)}
        >
          <SelectTrigger
            className="w-32"
            data-testid="select-bonus-status-filter"
            aria-labelledby="worker-bonuses-status-filter"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("factory-staff.all")}</SelectItem>
            <SelectItem value="pending">{t("factory-staff.pending")}</SelectItem>
            <SelectItem value="paid">{t("factory-staff.paid")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

function PendingBonuses({ total }: { total: number }) {
  const { tNode } = useModuleTranslation(factoryStaffCatalog);
  if (total <= 0) return null;
  return (
    <div className="flex items-center gap-2 p-3 rounded-md bg-warning-soft border border-warning-soft-border">
      <Gift className="h-4 w-4 text-warning-soft-foreground shrink-0" />
      <span className="text-sm text-warning-soft-foreground">
        {tNode("factory-staff.pendingBonusesUnpaid", { total: <strong>{formatFixed(total)}</strong> })}
      </span>
    </div>
  );
}

function WorkerBonusesSection({ bonuses }: { bonuses: ReturnType<typeof useFactoryWorkerBonusesTabState>["bonuses"] }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <RowsExportMenu
      title={t("factory-staff.workerBonuses")}
      rows={bonuses}
      columns={[
        { header: t("factory-staff.worker"), value: (b) => b.workerName },
        { header: t("factory-staff.date2"), value: (b) => b.bonusDate },
        { header: t("factory-staff.amountUsd"), value: (b) => parseFloat(b.amount || "0"), type: "number" },
        {
          header: t("factory-staff.status"),
          value: (b) =>
            b.status === "paid"
              ? t("factory-staff.paid")
              : b.status === "reversed"
                ? t("factory-staff.reversed")
                : t("factory-staff.pending"),
        },
        {
          header: t("factory-staff.notes"),
          value: (b) =>
            (b.notes || "") +
            (b.voucherId ? ` · ${factoryStaffText("factory-staff.voucher3", { id: b.voucherId })}` : ""),
        },
      ]}
      resource="factory.payroll"
      size="default"
      data-testid="button-export-worker-bonuses"
    />
  );
}
