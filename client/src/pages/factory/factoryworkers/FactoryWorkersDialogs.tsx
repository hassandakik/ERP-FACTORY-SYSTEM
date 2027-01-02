import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";

import { FactoryWorkerFormFields } from "./FactoryWorkerFormFields";
import { PersonAttendanceDeviceSection } from "../people/PersonAttendanceDeviceSection";
import { PersonFormDialog } from "../people/PersonFormDialog";
import { FactoryWorkerEndContractDialog, type FactoryWorkersModelProps } from "./FactoryWorkerEndContractDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";

export function FactoryWorkersDialogs({ model }: FactoryWorkersModelProps) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const {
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
    handleCalculate,
    handleEndContract,
    balance,
  } = model;

  const categoryForm = useLinkedDialogForm({ name: catName });
  return (
    <>
      {/* Category dialog */}
      <FormDialog
        open={categoryDialogOpen}
        onOpenChange={(open) => !open && setCategoryDialogOpen(false)}
        form={categoryForm}
        title={editingCategory ? t("factory-staff.editCategory") : t("factory-staff.newCategory")}
        description={editingCategory ? t("factory-staff.updateTheCategoryName") : t("factory-staff.createAGroupOf")}
        onSubmit={handleSaveCategory}
        pending={createCatMutation.isPending || updateCatMutation.isPending}
        submit={{
          label: editingCategory ? t("factory-staff.update") : t("factory-staff.create2"),
          pendingLabel: t("factory-staff.saving2"),
          testId: "button-save-cat",
        }}
        cancel={{ label: t("factory-staff.cancel"), testId: "button-cancel-cat" }}
        otherErrors="caller"
        contentClassName="max-w-md"
        contentTestId="dialog-category-form"
      >
        <FormTextField
          control={categoryForm.control}
          name="name"
          label={t("factory-staff.categoryName")}
          onValueChange={setCatName}
          inputProps={{ placeholder: t("factory-staff.eGPressingTeam") }}
          testId="input-cat-name"
        />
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
      </FormDialog>

      <WorkerEditDialog model={model} />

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

function WorkerEditDialog({ model }: FactoryWorkersModelProps) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const {
    createOpen,
    setCreateOpen,
    editingWorker,
    setEditingWorker,
    resetForm,
    handleSubmit,
    createMutation,
    updateMutation,
  } = model;
  return (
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
      {editingWorker && model.canChangeExistingRecords && (
        <PersonAttendanceDeviceSection
          kind="worker"
          personId={editingWorker.id}
          name={editingWorker.fullName}
          code={editingWorker.employeeCode}
        />
      )}
    </PersonFormDialog>
  );
}
