import { formatFixed } from "@/lib/format";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useFactoryEmployeeBonusesTabState } from "./useFactoryEmployeeBonusesTabState";
import { FactoryEmployeeBonusesTabSection } from "./FactoryEmployeeBonusesTabSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

export default function FactoryEmployeeBonusesTab() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const {
    AdminDialog,
    addForm,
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
    setAddForm,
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

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <AddBonusHeader />
          <div className="space-y-3">
            <div>
              <Label htmlFor="select-bonus-employee">{t("factory-payroll.employee")}</Label>
              <Select value={addForm.employeeId} onValueChange={(v) => setAddForm((f) => ({ ...f, employeeId: v }))}>
                <SelectTrigger id="select-bonus-employee" data-testid="select-bonus-employee">
                  <SelectValue placeholder={t("factory-payroll.selectEmployee")} />
                </SelectTrigger>
                <SelectContent>
                  {employees.map((e) => (
                    <SelectItem key={e.id} value={String(e.id)}>
                      {e.firstName} {e.lastName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="input-bonus-date">{t("factory-payroll.date")}</Label>
                <Input
                  id="input-bonus-date"
                  type="date"
                  value={addForm.bonusDate}
                  onChange={(e) => setAddForm((f) => ({ ...f, bonusDate: e.target.value }))}
                  data-testid="input-bonus-date"
                />
              </div>
              <div>
                <Label htmlFor="input-bonus-amount">{t("factory-payroll.amount")}</Label>
                <NumericInput
                  id="input-bonus-amount"
                  placeholder="0.00"
                  value={addForm.amount}
                  onChange={(e) => setAddForm((f) => ({ ...f, amount: e.target.value }))}
                  data-testid="input-bonus-amount"
                />
              </div>
            </div>
            <div>
              <Label htmlFor="input-bonus-notes">{t("factory-payroll.notesOptional")}</Label>
              <Textarea
                id="input-bonus-notes"
                placeholder={t("factory-payroll.eGPerformanceBonus")}
                value={addForm.notes}
                onChange={(e) => setAddForm((f) => ({ ...f, notes: e.target.value }))}
                rows={2}
                data-testid="input-bonus-notes"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>
              {t("factory-payroll.cancel")}
            </Button>
            <Button
              onClick={() => wrapAdminAction(() => addMutation.mutate(), t("factory-payroll.creditBonus"))}
              disabled={addMutation.isPending || !addForm.employeeId || !addForm.amount}
              data-testid="button-confirm-add-bonus"
            >
              {addMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin me-2" /> : null}
              {t("factory-payroll.creditBonus")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
              disabled={deleteMutation.isPending}
              data-testid="button-confirm-delete-bonus"
            >
              {deleteMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin me-2" /> : null}
              {t("factory-payroll.reverseBonus")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {AdminDialog}
    </div>
  );
}

function AddBonusHeader() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <DialogHeader>
      <DialogTitle>{t("factory-payroll.addEmployeeBonus")}</DialogTitle>
      <DialogDescription>{t("factory-payroll.theBonusAmountWill")}</DialogDescription>
    </DialogHeader>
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
