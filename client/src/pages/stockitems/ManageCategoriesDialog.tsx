// Extracted from ./StockItemsDialogs.tsx
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/page-state";
import { Check, Layers, Pencil, Plus, Trash2, X } from "lucide-react";
import type { StockCategory } from "@/pages/stockitems/types";
import type { UseMutationResult } from "@tanstack/react-query";
import type { ClientErrorLike } from "@/lib/clientError";
import { confirmDestructive } from "@/components/ConfirmHost";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

const ICON_BUTTON = { size: "icon", variant: "ghost" } as const;

/** Escape while renaming cancels the rename and leaves the dialog open. */
export function ManageCategoriesDialog({
  manageCategoriesOpen,
  setManageCategoriesOpen,
  stockCategories,
  editingCategoryId,
  editingCategoryName,
  setEditingCategoryName,
  updateCategoryMutation,
  setEditingCategoryId,
  deleteCategoryMutation,
  newCategoryName,
  setNewCategoryName,
  createCategoryMutation,
}: {
  manageCategoriesOpen: boolean;
  setManageCategoriesOpen: React.Dispatch<React.SetStateAction<boolean>>;
  stockCategories: StockCategory[];
  editingCategoryId: number | null;
  editingCategoryName: string;
  setEditingCategoryName: React.Dispatch<React.SetStateAction<string>>;
  updateCategoryMutation: UseMutationResult<Response, ClientErrorLike, { id: number; name: string }, unknown>;
  setEditingCategoryId: React.Dispatch<React.SetStateAction<number | null>>;
  deleteCategoryMutation: UseMutationResult<Response, ClientErrorLike, number, unknown>;
  newCategoryName: string;
  setNewCategoryName: React.Dispatch<React.SetStateAction<string>>;
  createCategoryMutation: UseMutationResult<Response, ClientErrorLike, string, unknown>;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const rename = (id: number) => {
    const name = editingCategoryName.trim();
    if (name) updateCategoryMutation.mutate({ id, name });
  };
  const stopEditing = () => {
    setEditingCategoryId(null);
    setEditingCategoryName("");
  };
  return (
    <Dialog open={manageCategoriesOpen} onOpenChange={setManageCategoriesOpen}>
      <DialogContent
        className="max-w-md"
        onEscapeKeyDown={(event) => editingCategoryId !== null && event.preventDefault()}
        data-testid="dialog-manage-categories"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Layers className="h-4 w-4" /> {t("stock-items.manageCategories")}
          </DialogTitle>
          <DialogDescription>{t("stock-items.addRenameOrRemove")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2 py-2 max-h-72 overflow-y-auto pe-1">
          {stockCategories.length === 0 && (
            <EmptyState title={t("stock-items.noCategoriesYetAdd")} className="min-h-0 py-4" />
          )}
          {stockCategories.map((category) => (
            <div key={category.id} className="flex items-center gap-2 group">
              {editingCategoryId === category.id ? (
                <>
                  <Input
                    value={editingCategoryName}
                    onChange={(event) => setEditingCategoryName(event.target.value)}
                    className="flex-1 h-8 text-sm"
                    autoFocus
                    onKeyDown={(event) => {
                      if (event.key === "Enter") rename(category.id);
                      if (event.key === "Escape") stopEditing();
                    }}
                    data-testid={`input-edit-category-${category.id}`}
                  />
                  <Button
                    {...ICON_BUTTON}
                    onClick={() => rename(category.id)}
                    disabled={updateCategoryMutation.isPending}
                    aria-label={t("stock-items.save")}
                    data-testid={`button-save-category-${category.id}`}
                  >
                    <Check className="h-4 w-4 text-success-soft-foreground" />
                  </Button>
                  <Button
                    {...ICON_BUTTON}
                    onClick={stopEditing}
                    aria-label={t("stock-items.cancel")}
                    data-testid={`button-cancel-category-${category.id}`}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </>
              ) : (
                <>
                  <span className="flex-1 text-sm px-2 py-1.5 rounded-md hover:bg-muted/50 cursor-default">
                    {category.name}
                  </span>
                  <Button
                    {...ICON_BUTTON}
                    onClick={() => {
                      setEditingCategoryId(category.id);
                      setEditingCategoryName(category.name);
                    }}
                    aria-label={t("stock-items.edit")}
                    data-testid={`button-edit-category-${category.id}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    {...ICON_BUTTON}
                    onClick={voidAsync(async () => {
                      if (await confirmDestructive(t("stock-items.delete"))) deleteCategoryMutation.mutate(category.id);
                    })}
                    disabled={deleteCategoryMutation.isPending}
                    aria-label={t("stock-items.delete")}
                    data-testid={`button-delete-category-${category.id}`}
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
            placeholder={t("stock-items.newCategoryName")}
            value={newCategoryName}
            onChange={(event) => setNewCategoryName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && newCategoryName.trim())
                createCategoryMutation.mutate(newCategoryName.trim());
            }}
            className="flex-1"
            data-testid="input-new-category"
          />
          <AddCategoryButton createCategoryMutation={createCategoryMutation} newCategoryName={newCategoryName} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AddCategoryButton({
  createCategoryMutation,
  newCategoryName,
}: {
  createCategoryMutation: UseMutationResult<Response, ClientErrorLike, string, unknown>;
  newCategoryName: string;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <Button
      onClick={() => {
        if (newCategoryName.trim()) createCategoryMutation.mutate(newCategoryName.trim());
      }}
      disabled={!newCategoryName.trim() || createCategoryMutation.isPending}
      className="gap-1.5"
      data-testid="button-add-category"
    >
      <Plus className="h-4 w-4" />
      {t("stock-items.add")}
    </Button>
  );
}
