// Extracted from ./PropertyRentalPage.tsx
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { UseMutationResult } from "@tanstack/react-query";
import type { ClientErrorLike } from "@/lib/clientError";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function PropertyRentalPageSection3({
  renameLocationGroup,
  setRenameGroup,
  testIdPrefix,
  newGroupName,
  setNewGroupName,
  renameGroup,
}: {
  renameLocationGroup: UseMutationResult<Response, ClientErrorLike, { unitId: number; locationGroup: string }, unknown>;
  setRenameGroup: Dispatch<SetStateAction<{ name: string; unitId: number; count: number } | null>>;
  testIdPrefix: string;
  newGroupName: string;
  setNewGroupName: Dispatch<SetStateAction<string>>;
  renameGroup: { name: string; unitId: number; count: number };
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && !renameLocationGroup.isPending && setRenameGroup(null)}>
      <DialogContent data-testid={`dialog-${testIdPrefix}-rename-group`}>
        <DialogHeader>
          <DialogTitle>Rename location group</DialogTitle>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="rename-rental-location-group">Group name</Label>
          <Input
            id="rename-rental-location-group"
            value={newGroupName}
            maxLength={120}
            onChange={(e) => setNewGroupName(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                newGroupName.trim() &&
                newGroupName.trim().toUpperCase() !== renameGroup.name.toUpperCase() &&
                !renameLocationGroup.isPending
              ) {
                renameLocationGroup.mutate({
                  unitId: renameGroup.unitId,
                  locationGroup: newGroupName.trim(),
                });
              }
            }}
            data-testid={`input-${testIdPrefix}-rename-group`}
          />
          <p className="text-xs text-muted-foreground">
            Renames this location for all its warehouses or shops in this company. Contracts, payments, and accounting
            records are unchanged.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setRenameGroup(null)} disabled={renameLocationGroup.isPending}>
            Cancel
          </Button>
          <Button
            onClick={() =>
              renameLocationGroup.mutate({ unitId: renameGroup.unitId, locationGroup: newGroupName.trim() })
            }
            disabled={
              !newGroupName.trim() ||
              newGroupName.trim().toUpperCase() === renameGroup.name.toUpperCase() ||
              renameLocationGroup.isPending
            }
            data-testid={`button-${testIdPrefix}-save-group`}
          >
            {renameLocationGroup.isPending ? "Saving…" : `Rename ${renameGroup.count} units`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
