/**
 * RenameLocationDialog — extracted from FactoryLocationInventory.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import type { useFactoryLocationInventory } from "../../factorylocationinventory/FactoryLocationInventoryModel";

type FactoryLocationInventoryModel = ReturnType<typeof useFactoryLocationInventory>;
import { useState } from "react";
import { useSaveAction } from "@/hooks/use-save-action";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";

export function RenameLocationDialog({
  renameDialogOpen,
  renameInput,
  renameLocationMutation,
  renamingLocation,
  setRenameDialogOpen,
  setRenameInput,
}: {
  renameDialogOpen: FactoryLocationInventoryModel["renameDialogOpen"];
  renameInput: FactoryLocationInventoryModel["renameInput"];
  renameLocationMutation: FactoryLocationInventoryModel["renameLocationMutation"];
  renamingLocation: FactoryLocationInventoryModel["renamingLocation"];
  setRenameDialogOpen: FactoryLocationInventoryModel["setRenameDialogOpen"];
  setRenameInput: FactoryLocationInventoryModel["setRenameInput"];
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const recordChanges = useExistingRecordChangeAccess();
  const [deleteMode, setDeleteMode] = useState(false);

  const deleteLocationMutation = useSaveAction({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("DELETE", `/api/locations/${id}`);
      return res.json();
    },
    invalidate: [[API.locations.list.path], ["/api/factory/locations"]],
    success: (result) => ({
      title: t("factory-stock.locationDeleted"),
      description: t("factory-stock.wasArchivedSafely", { name: String(result.name) }),
    }),
    onSaved: () => {
      setDeleteMode(false);
      setRenameDialogOpen(false);
    },
    errorTitle: t("factory-stock.cannotDeleteLocation"),
  });

  const closeDialog = () => {
    setDeleteMode(false);
    setRenameDialogOpen(false);
  };

  const form = useLinkedDialogForm({ name: renameInput });
  const submit = () => {
    if (!renamingLocation) return;
    if (deleteMode) deleteLocationMutation.mutate(renamingLocation.id);
    else if (renameInput.trim()) {
      renameLocationMutation.mutate({ id: renamingLocation.id, name: renameInput.trim() });
    }
  };

  return (
    <FormDialog
      open={renameDialogOpen}
      onOpenChange={(open) => {
        if (!open) closeDialog();
      }}
      form={form}
      title={deleteMode ? t("factory-stock.deleteLocation") : t("factory-stock.manageLocation")}
      description={<LocationDialogDescription deleteMode={deleteMode} renamingLocation={renamingLocation} />}
      onSubmit={submit}
      submit={{
        disabled: deleteMode ? !renamingLocation : !renameInput.trim(),
        hidden: !recordChanges.allowed,
        variant: deleteMode ? "destructive" : undefined,
        label: deleteMode ? t("factory-stock.deleteLocation") : t("factory-stock.rename"),
        pendingLabel: deleteMode ? t("factory-stock.deleting") : t("factory-stock.saving2"),
        testId: deleteMode ? "button-delete-location-confirm" : "button-rename-confirm",
      }}
      pending={deleteMode ? deleteLocationMutation.isPending : renameLocationMutation.isPending}
      cancel={{ hidden: deleteMode, label: t("factory-stock.cancel"), testId: "button-rename-cancel" }}
      otherErrors="caller"
      extraActions={
        deleteMode ? (
          <Button
            type="button"
            variant="outline"
            disabled={deleteLocationMutation.isPending}
            onClick={() => setDeleteMode(false)}
          >
            {t("factory-stock.cancel")}
          </Button>
        ) : (
          recordChanges.allowed && (
            <Button
              type="button"
              variant="destructive"
              className="sm:me-auto"
              onClick={() => setDeleteMode(true)}
              data-testid="button-delete-location"
            >
              {t("factory-stock.deleteLocation")}
            </Button>
          )
        )
      }
    >
      {deleteMode ? (
        <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
          {t("factory-stock.aLocationWithStock")}
        </div>
      ) : (
        <FormTextField
          control={form.control}
          name="name"
          label={<span className="sr-only">{t("factory-stock.locationName")}</span>}
          onValueChange={setRenameInput}
          inputProps={{ placeholder: t("factory-stock.locationName"), autoFocus: true }}
          testId="input-rename-location"
        />
      )}
    </FormDialog>
  );
}

function LocationDialogDescription({
  deleteMode,
  renamingLocation,
}: {
  deleteMode: boolean;
  renamingLocation: FactoryLocationInventoryModel["renamingLocation"];
}) {
  const { tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <>
      {deleteMode ? (
        <>
          {tNode("factory-stock.thisSafelyArchivesHistorical", {
            name: <strong>{renamingLocation?.name}</strong>,
          })}
        </>
      ) : (
        <>{tNode("factory-stock.renameOrDeleteIt", { name: <strong>{renamingLocation?.name}</strong> })}</>
      )}
    </>
  );
}
