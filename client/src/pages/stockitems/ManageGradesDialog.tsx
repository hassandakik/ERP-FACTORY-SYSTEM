// Extracted from ./StockItemsDialogs.tsx
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/page-state";
import { Check, Pencil, Plus, Tag, Trash2, X } from "lucide-react";
import type { StockGrade } from "@/pages/stockitems/types";
import type { UseMutationResult } from "@tanstack/react-query";
import type { ClientErrorLike } from "@/lib/clientError";
import { confirmDestructive } from "@/components/ConfirmHost";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

const ICON_BUTTON = { size: "icon", variant: "ghost" } as const;

/** Escape while renaming cancels the rename and leaves the dialog open. */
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
  updateGradeMutation: UseMutationResult<Response, ClientErrorLike, { id: number; name: string }, unknown>;
  setEditingGradeId: React.Dispatch<React.SetStateAction<number | null>>;
  deleteGradeMutation: UseMutationResult<Response, ClientErrorLike, number, unknown>;
  newGradeName: string;
  setNewGradeName: React.Dispatch<React.SetStateAction<string>>;
  createGradeMutation: UseMutationResult<Response, ClientErrorLike, string, unknown>;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const rename = (id: number) => {
    const name = editingGradeName.trim();
    if (name) updateGradeMutation.mutate({ id, name });
  };
  const stopEditing = () => {
    setEditingGradeId(null);
    setEditingGradeName("");
  };
  return (
    <Dialog open={manageGradesOpen} onOpenChange={setManageGradesOpen}>
      <DialogContent
        className="max-w-md"
        onEscapeKeyDown={(event) => editingGradeId !== null && event.preventDefault()}
        data-testid="dialog-manage-grades"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Tag className="h-4 w-4" /> {t("stock-items.manageGrades")}
          </DialogTitle>
          <DialogDescription>{t("stock-items.addRenameOrRemove2")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2 py-2 max-h-72 overflow-y-auto pe-1">
          {stockGrades.length === 0 && <EmptyState title={t("stock-items.noGradesYetAdd")} className="min-h-0 py-4" />}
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
                      if (event.key === "Enter") rename(grade.id);
                      if (event.key === "Escape") stopEditing();
                    }}
                    data-testid={`input-edit-grade-${grade.id}`}
                  />
                  <Button
                    {...ICON_BUTTON}
                    onClick={() => rename(grade.id)}
                    disabled={updateGradeMutation.isPending}
                    aria-label={t("stock-items.save")}
                    data-testid={`button-save-grade-${grade.id}`}
                  >
                    <Check className="h-4 w-4 text-success-soft-foreground" />
                  </Button>
                  <Button
                    {...ICON_BUTTON}
                    onClick={stopEditing}
                    aria-label={t("stock-items.cancel")}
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
                    aria-label={t("stock-items.edit")}
                    data-testid={`button-edit-grade-${grade.id}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    {...ICON_BUTTON}
                    onClick={voidAsync(async () => {
                      if (await confirmDestructive(t("stock-items.delete"))) deleteGradeMutation.mutate(grade.id);
                    })}
                    disabled={deleteGradeMutation.isPending}
                    aria-label={t("stock-items.delete")}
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
            placeholder={t("stock-items.newGradeName")}
            value={newGradeName}
            onChange={(event) => setNewGradeName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && newGradeName.trim()) createGradeMutation.mutate(newGradeName.trim());
            }}
            className="flex-1"
            data-testid="input-new-grade"
          />
          <AddGradeButton createGradeMutation={createGradeMutation} newGradeName={newGradeName} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AddGradeButton({
  createGradeMutation,
  newGradeName,
}: {
  createGradeMutation: UseMutationResult<Response, ClientErrorLike, string, unknown>;
  newGradeName: string;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <Button
      onClick={() => {
        if (newGradeName.trim()) createGradeMutation.mutate(newGradeName.trim());
      }}
      disabled={!newGradeName.trim() || createGradeMutation.isPending}
      className="gap-1.5"
      data-testid="button-add-grade"
    >
      <Plus className="h-4 w-4" />
      {t("stock-items.add")}
    </Button>
  );
}
