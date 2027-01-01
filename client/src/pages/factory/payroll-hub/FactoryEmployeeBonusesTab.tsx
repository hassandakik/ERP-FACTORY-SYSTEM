import { formatFixed } from "@/lib/format";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { useFactoryEmployeeBonusesTabState } from "./useFactoryEmployeeBonusesTabState";
import { FactoryEmployeeBonusesTabSection } from "./FactoryEmployeeBonusesTabSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";
import { FactoryEmployeeBonusDialog } from "./FactoryEmployeeBonusDialog";

export default function FactoryEmployeeBonusesTab() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const {
    AdminDialog,
    addMutation,
    addOpen,
    bonuses,
    deleteConfirm,
    deleteMutation,
    empFilter,
    employees,
    endDate,
    exportBonusesCsv,
    isLoading,
    recordChanges,
    search,
    setAddOpen,
    setDeleteConfirm,
    setEmpFilter,
    setEndDate,
    setSearch,
    setShowFilters,
    setStartDate,
    setVisibleColumns,
    showFilters,
    shownBonuses,
    startDate,
    totalBonuses,
    visibleColumns,
    wrapAdminAction,
  } = useFactoryEmployeeBonusesTabState();

  return (
    <div className="space-y-5">
      <FactoryEmployeeBonusesTabSection
        bonuses={bonuses}
        empFilter={empFilter}
        employees={employees}
        endDate={endDate}
        exportBonusesCsv={exportBonusesCsv}
        isLoading={isLoading}
        recordChanges={recordChanges}
        search={search}
        setAddOpen={setAddOpen}
        setDeleteConfirm={setDeleteConfirm}
        setEmpFilter={setEmpFilter}
        setEndDate={setEndDate}
        setSearch={setSearch}
        setShowFilters={setShowFilters}
        setStartDate={setStartDate}
        setVisibleColumns={setVisibleColumns}
        showFilters={showFilters}
        shownBonuses={shownBonuses}
        startDate={startDate}
        totalBonuses={totalBonuses}
        visibleColumns={visibleColumns}
      />

      <FactoryEmployeeBonusDialog
        addMutation={addMutation}
        addOpen={addOpen}
        employees={employees}
        setAddOpen={setAddOpen}
        wrapAdminAction={wrapAdminAction}
      />

      <Dialog open={!!deleteConfirm} onOpenChange={(o) => !o && setDeleteConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("factory-payroll.reverseBonus")}</DialogTitle>
            <ThisWillReverseAndSection deleteConfirm={deleteConfirm} />
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteConfirm(null)}>
              {t("factory-payroll.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() =>
                wrapAdminAction(
                  () => deleteConfirm && deleteMutation.mutate(deleteConfirm.id),
                  t("factory-payroll.reverseBonus")
                )
              }
              isLoading={deleteMutation.isPending && t("factory-payroll.reverseBonus")}
              data-testid="button-confirm-delete-bonus"
            >
              {t("factory-payroll.reverseBonus")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {AdminDialog}
    </div>
  );
}

function ThisWillReverseAndSection({
  deleteConfirm,
}: {
  deleteConfirm: ReturnType<typeof useFactoryEmployeeBonusesTabState>["deleteConfirm"];
}) {
  const { tNode } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <DialogDescription>
      {tNode("factory-payroll.thisWillReverseAnd", {
        deleteConfirm: <strong>{deleteConfirm && formatFixed(deleteConfirm.amount)}</strong>,
        firstName: deleteConfirm?.firstName,
        lastName: deleteConfirm?.lastName,
      })}
    </DialogDescription>
  );
}
