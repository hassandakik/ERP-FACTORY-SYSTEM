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

export function FactoryWorkersDialogs({ model }: FactoryWorkersModelProps) {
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
          <DialogHeader>
            <DialogTitle>{editingCategory ? "Edit Category" : "New Category"}</DialogTitle>
            <DialogDescription>
              {editingCategory
                ? "Update the category name and worker assignments."
                : "Create a group of workers for easy filtering."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <CategoryNameField catName={catName} setCatName={setCatName} />
            <div className="space-y-2">
              <Label className="text-xs">Workers</Label>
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
                          Inactive
                        </Badge>
                      )}
                    </label>
                  ))}
                {(workers ?? []).filter((w) => w.active || catWorkerIds.includes(w.id)).length === 0 && (
                  <p className="text-sm text-muted-foreground px-3 py-4 text-center">No workers available</p>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {catWorkerIds.filter((id) => (workers ?? []).find((w) => w.id === id && w.active)).length} active
                workers selected. Inactive workers are automatically excluded.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCategoryDialogOpen(false)} data-testid="button-cancel-cat">
              Cancel
            </Button>
            <Button
              onClick={handleSaveCategory}
              disabled={createCatMutation.isPending || updateCatMutation.isPending}
              data-testid="button-save-cat"
            >
              {createCatMutation.isPending || updateCatMutation.isPending
                ? "Saving..."
                : editingCategory
                  ? "Update"
                  : "Create"}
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
        title={editingWorker ? "Edit Worker" : "Add Worker"}
        description={editingWorker ? "Update worker details" : "Fill in the worker details below"}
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
  return (
    <div className="space-y-1">
      <Label className="text-xs" htmlFor="input-cat-name">
        Category Name *
      </Label>
      <Input
        id="input-cat-name"
        value={catName}
        onChange={(e) => setCatName(e.target.value)}
        placeholder="e.g. Pressing Team A"
        data-testid="input-cat-name"
      />
    </div>
  );
}
