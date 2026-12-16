// Extracted from ./StockItemsDialogs.tsx
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/page-state";
import { Check, Pencil, Plus, Tag, Trash2, X } from "lucide-react";
import type { StockGrade } from "@/pages/stockitems/types";
import type { UseMutationResult } from "@tanstack/react-query";
import { confirmDestructive } from "@/components/ConfirmHost";
import { voidAsync } from "@/lib/voidAsync";

const ICON_BUTTON = { size: "icon", variant: "ghost" } as const;

export function ManageGradesDialog({
  manageGradesOpen,
  setManageGradesOpen,
  stockGrades,
  editingGradeId,
  editingGradeName,
  setEditingGradeName,
  updateGradeMutation,
  setEditingGradeId,
  deleteGradeMutation,
  newGradeName,
  setNewGradeName,
  createGradeMutation,
}: {
  manageGradesOpen: boolean;
  setManageGradesOpen: React.Dispatch<React.SetStateAction<boolean>>;
  stockGrades: StockGrade[];
  editingGradeId: number | null;
  editingGradeName: string;
  setEditingGradeName: React.Dispatch<React.SetStateAction<string>>;
  updateGradeMutation: UseMutationResult<Response, Error, { id: number; name: string }, unknown>;
  setEditingGradeId: React.Dispatch<React.SetStateAction<number | null>>;
  deleteGradeMutation: UseMutationResult<Response, Error, number, unknown>;
  newGradeName: string;
  setNewGradeName: React.Dispatch<React.SetStateAction<string>>;
  createGradeMutation: UseMutationResult<Response, Error, string, unknown>;
}) {
  return (
    <Dialog open={manageGradesOpen} onOpenChange={setManageGradesOpen}>
      <DialogContent className="max-w-md" data-testid="dialog-manage-grades">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Tag className="h-4 w-4" /> Manage Grades
          </DialogTitle>
          <DialogDescription>Add, rename, or remove stock grades.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2 py-2 max-h-72 overflow-y-auto pe-1">
          {stockGrades.length === 0 && <EmptyState title="No grades yet. Add one below." className="min-h-0 py-4" />}
          {stockGrades.map((grade) => (
            <div key={grade.id} className="flex items-center gap-2 group">
              {editingGradeId === grade.id ? (
                <>
                  <Input
                    value={editingGradeName}
                    onChange={(event) => setEditingGradeName(event.target.value)}
                    className="flex-1 h-8 text-sm"
                    autoFocus
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && editingGradeName.trim()) {
                        updateGradeMutation.mutate({ id: grade.id, name: editingGradeName.trim() });
                      }
                      if (event.key === "Escape") {
                        setEditingGradeId(null);
                        setEditingGradeName("");
                      }
                    }}
                    data-testid={`input-edit-grade-${grade.id}`}
                  />
                  <Button
                    {...ICON_BUTTON}
                    onClick={() => {
                      if (editingGradeName.trim()) {
                        updateGradeMutation.mutate({ id: grade.id, name: editingGradeName.trim() });
                      }
                    }}
                    disabled={updateGradeMutation.isPending}
                    aria-label="Save"
                    data-testid={`button-save-grade-${grade.id}`}
                  >
                    <Check className="h-4 w-4 text-success-soft-foreground" />
                  </Button>
                  <Button
                    {...ICON_BUTTON}
                    onClick={() => {
                      setEditingGradeId(null);
                      setEditingGradeName("");
                    }}
                    aria-label="Cancel"
                    data-testid={`button-cancel-grade-${grade.id}`}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </>
              ) : (
                <>
                  <span className="flex-1 text-sm px-2 py-1.5 rounded-md hover:bg-muted/50 cursor-default">
                    {grade.name}
                  </span>
                  <Button
                    {...ICON_BUTTON}
                    onClick={() => {
                      setEditingGradeId(grade.id);
                      setEditingGradeName(grade.name);
                    }}
                    aria-label="Edit"
                    data-testid={`button-edit-grade-${grade.id}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    {...ICON_BUTTON}
                    onClick={voidAsync(async () => {
                      if (await confirmDestructive("Delete")) deleteGradeMutation.mutate(grade.id);
                    })}
                    disabled={deleteGradeMutation.isPending}
                    aria-label="Delete"
                    data-testid={`button-delete-grade-${grade.id}`}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                </>
              )}
            </div>
          ))}
        </div>
        <div className="flex gap-2 pt-2 border-t">
          <Input
            placeholder="New grade name..."
            value={newGradeName}
            onChange={(event) => setNewGradeName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && newGradeName.trim()) createGradeMutation.mutate(newGradeName.trim());
            }}
            className="flex-1"
            data-testid="input-new-grade"
          />
          <Button
            onClick={() => {
              if (newGradeName.trim()) createGradeMutation.mutate(newGradeName.trim());
            }}
            disabled={!newGradeName.trim() || createGradeMutation.isPending}
            className="gap-1.5"
            data-testid="button-add-grade"
          >
            <Plus className="h-4 w-4" />
            Add
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
