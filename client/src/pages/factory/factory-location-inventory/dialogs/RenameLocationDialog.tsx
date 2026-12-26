/**
 * RenameLocationDialog — extracted from FactoryLocationInventory.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import type { useFactoryLocationInventory } from "../../factorylocationinventory/FactoryLocationInventoryModel";

type FactoryLocationInventoryModel = ReturnType<typeof useFactoryLocationInventory>;
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";
import { saveErrorToast } from "@/lib/saveErrorToast";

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
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const [deleteMode, setDeleteMode] = useState(false);

  const deleteLocationMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("DELETE", `/api/locations/${id}`);
      return res.json();
    },
    onSuccess: (result) => {
      toast({
        title: t("factory-stock.locationDeleted"),
        description: t("factory-stock.wasArchivedSafely", { name: String(result.name) }),
      });
      void queryClient.invalidateQueries({ queryKey: [API.locations.list.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/locations"] });
      setDeleteMode(false);
      setRenameDialogOpen(false);
    },
    onError: saveErrorToast(toast, { title: t("factory-stock.cannotDeleteLocation") }),
  });

  const closeDialog = () => {
    setDeleteMode(false);
    setRenameDialogOpen(false);
  };

  return (
    <Dialog
      open={renameDialogOpen}
      onOpenChange={(open) => {
        if (!open && !deleteLocationMutation.isPending) closeDialog();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {deleteMode ? t("factory-stock.deleteLocation") : t("factory-stock.manageLocation")}
          </DialogTitle>
          <ThisSafelyArchivesHistoricalDialog deleteMode={deleteMode} renamingLocation={renamingLocation} />
        </DialogHeader>

        {deleteMode ? (
          <div className="space-y-3 py-2">
            <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
              {t("factory-stock.aLocationWithStock")}
            </div>
          </div>
        ) : (
          <div className="py-2">
            <Input
              value={renameInput}
              onChange={(e) => setRenameInput(e.target.value)}
              placeholder={t("factory-stock.locationName")}
              data-testid="input-rename-location"
              onKeyDown={(e) => {
                if (e.key === "Enter" && recordChanges.allowed && renameInput.trim() && renamingLocation) {
                  renameLocationMutation.mutate({ id: renamingLocation.id, name: renameInput.trim() });
                }
              }}
              autoFocus
            />
          </div>
        )}

        <DialogFooter className="sm:justify-between">
          {deleteMode ? (
            <>
              <Button
                variant="outline"
                disabled={deleteLocationMutation.isPending}
                onClick={() => {
                  setDeleteMode(false);
                }}
              >
                {t("factory-stock.cancel")}
              </Button>
              {recordChanges.allowed && (
                <Button
                  variant="destructive"
                  onClick={() => renamingLocation && deleteLocationMutation.mutate(renamingLocation.id)}
                  disabled={!renamingLocation || deleteLocationMutation.isPending}
                  data-testid="button-delete-location-confirm"
                >
                  {deleteLocationMutation.isPending ? t("factory-stock.deleting") : t("factory-stock.deleteLocation")}
                </Button>
              )}
            </>
          ) : (
            <>
              {recordChanges.allowed && (
                <Button variant="destructive" onClick={() => setDeleteMode(true)} data-testid="button-delete-location">
                  {t("factory-stock.deleteLocation")}
                </Button>
              )}
              <div className="flex gap-2">
                <Button variant="outline" onClick={closeDialog} data-testid="button-rename-cancel">
                  {t("factory-stock.cancel")}
                </Button>
                {recordChanges.allowed && (
                  <Button
                    onClick={() => {
                      if (renameInput.trim() && renamingLocation) {
                        renameLocationMutation.mutate({ id: renamingLocation.id, name: renameInput.trim() });
                      }
                    }}
                    disabled={!renameInput.trim() || renameLocationMutation.isPending}
                    data-testid="button-rename-confirm"
                  >
                    {renameLocationMutation.isPending ? t("factory-stock.saving2") : t("factory-stock.rename")}
                  </Button>
                )}
              </div>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ThisSafelyArchivesHistoricalDialog({
  deleteMode,
  renamingLocation,
}: {
  deleteMode: boolean;
  renamingLocation: FactoryLocationInventoryModel["renamingLocation"];
}) {
  const { tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <DialogDescription>
      {deleteMode ? (
        <>
          {tNode("factory-stock.thisSafelyArchivesHistorical", {
            name: <strong>{renamingLocation?.name}</strong>,
          })}
        </>
      ) : (
        <>{tNode("factory-stock.renameOrDeleteIt", { name: <strong>{renamingLocation?.name}</strong> })}</>
      )}
    </DialogDescription>
  );
}
