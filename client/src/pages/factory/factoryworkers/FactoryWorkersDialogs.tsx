import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

import { FactoryWorkerFormFields } from "./FactoryWorkerFormFields";
import { PersonFormDialog } from "../people/PersonFormDialog";
import { FactoryWorkerEndContractDialog, type FactoryWorkersModelProps } from "./FactoryWorkerEndContractDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export function FactoryWorkersDialogs({ model }: FactoryWorkersModelProps) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const {
    createOpen,
    setCreateOpen,
    editingWorker,
    setEditingWorker,
    endContractWorker,
    setEndContractWorker,
    endStep,
    setEndStep,
    endStart,
    setEndStart,
    endEnd,
    setEndEnd,
    endCalculating,
    endResult,
    setEndResult,
    endCashAccountId,
    setEndCashAccountId,
    endSubmitting,
    cashAccounts,
    workers,
    categoryDialogOpen,
    setCategoryDialogOpen,
    editingCategory,
    catName,
    setCatName,
    catWorkerIds,
    createCatMutation,
    updateCatMutation,
    toggleCatWorker,
    handleSaveCategory,
    createMutation,
    updateMutation,
    resetForm,
    handleSubmit,
    handleCalculate,
    handleEndContract,
    balance,
  } = model;

  return (
    <>
      {/* Category dialog */}
      <Dialog
        open={categoryDialogOpen}
        onOpenChange={(open) => {
          if (!open) setCategoryDialogOpen(false);
        }}
      >
        <DialogContent className="max-w-md" data-testid="dialog-category-form">
          <EditCategoryDialogHeader editingCategory={editingCategory} />
          <div className="space-y-4">
            <CategoryNameField catName={catName} setCatName={setCatName} />
            <div className="space-y-2">
              <Label className="text-xs">{t("factory-staff.workers")}</Label>
              <div className="border rounded-md divide-y max-h-64 overflow-y-auto">
                {(workers ?? [])
                  .filter((w) => w.active || catWorkerIds.includes(w.id))
                  .map((w) => (
                    <label
                      key={w.id}
                      className={`flex items-center gap-3 px-3 py-2 cursor-pointer hover-elevate ${!w.active ? "opacity-50" : ""}`}
                      data-testid={`label-cat-worker-${w.id}`}
                    >
                      <Checkbox
                        checked={catWorkerIds.includes(w.id)}
                        onCheckedChange={() => {
                          if (w.active || catWorkerIds.includes(w.id)) toggleCatWorker(w.id);
                        }}
                        disabled={!w.active && !catWorkerIds.includes(w.id)}
                        data-testid={`checkbox-cat-worker-${w.id}`}
                      />
                      <span className="text-sm flex-1">{w.fullName}</span>
                      {!w.active && (
                        <Badge variant="secondary" className="text-xs no-default-active-elevate">
                          {t("factory-staff.inactive")}
                        </Badge>
                      )}
                    </label>
                  ))}
                {(workers ?? []).filter((w) => w.active || catWorkerIds.includes(w.id)).length === 0 && (
                  <p className="text-sm text-muted-foreground px-3 py-4 text-center">
                    {t("factory-staff.noWorkersAvailable")}
                  </p>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {catWorkerIds.filter((id) => (workers ?? []).find((w) => w.id === id && w.active)).length}{" "}
                {t("factory-staff.activeWorkersSelectedInactive")}
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCategoryDialogOpen(false)} data-testid="button-cancel-cat">
              {t("factory-staff.cancel")}
            </Button>
            <Button
              onClick={handleSaveCategory}
              disabled={createCatMutation.isPending || updateCatMutation.isPending}
              data-testid="button-save-cat"
            >
              {createCatMutation.isPending || updateCatMutation.isPending
                ? t("factory-staff.saving2")
                : editingCategory
                  ? t("factory-staff.update")
                  : t("factory-staff.create2")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PersonFormDialog
        open={createOpen || editingWorker !== null}
        onOpenChange={(open) => {
          if (!open) {
            setCreateOpen(false);
            setEditingWorker(null);
            resetForm();
          }
        }}
        title={editingWorker ? t("factory-staff.editWorker") : t("factory-staff.addWorker")}
        description={editingWorker ? t("factory-staff.updateWorkerDetails") : t("factory-staff.fillInTheWorker")}
        onSave={handleSubmit}
        saving={createMutation.isPending || updateMutation.isPending}
        testIds={{ dialog: "dialog-worker-form", cancel: "button-cancel-worker", save: "button-submit-worker" }}
      >
        <FactoryWorkerFormFields model={model} />
      </PersonFormDialog>

      <FactoryWorkerEndContractDialog
        endContractWorker={endContractWorker}
        setEndContractWorker={setEndContractWorker}
        endStep={endStep}
        endStart={endStart}
        setEndStart={setEndStart}
        endEnd={endEnd}
        setEndEnd={setEndEnd}
        handleCalculate={handleCalculate}
        endCalculating={endCalculating}
        endResult={endResult}
        balance={balance}
        endCashAccountId={endCashAccountId}
        setEndCashAccountId={setEndCashAccountId}
        cashAccounts={cashAccounts}
        setEndStep={setEndStep}
        setEndResult={setEndResult}
        handleEndContract={handleEndContract}
        endSubmitting={endSubmitting}
      />
    </>
  );
}

function CategoryNameField({ catName, setCatName }: Pick<FactoryWorkersModelProps["model"], "catName" | "setCatName">) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="space-y-1">
      <Label className="text-xs" htmlFor="input-cat-name">
        {t("factory-staff.categoryName")}
      </Label>
      <Input
        id="input-cat-name"
        value={catName}
        onChange={(e) => setCatName(e.target.value)}
        placeholder={t("factory-staff.eGPressingTeam")}
        data-testid="input-cat-name"
      />
    </div>
  );
}

function EditCategoryDialogHeader({
  editingCategory,
}: {
  editingCategory: { id: number; name: string; createdAt: Date; companyId: number; workerIds: unknown } | null;
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <DialogHeader>
      <DialogTitle>{editingCategory ? t("factory-staff.editCategory") : t("factory-staff.newCategory")}</DialogTitle>
      <DialogDescription>
        {editingCategory ? t("factory-staff.updateTheCategoryName") : t("factory-staff.createAGroupOf")}
      </DialogDescription>
    </DialogHeader>
  );
}
