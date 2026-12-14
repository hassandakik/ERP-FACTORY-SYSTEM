// Extracted from ./StockItemsDialogs.tsx
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/page-state";
import { Check, Layers, Pencil, Plus, Trash2, X } from "lucide-react";
import type { StockCategory } from "@/pages/stockitems/types";
import type { UseMutationResult } from "@tanstack/react-query";
import { confirmDestructive } from "@/components/ConfirmHost";
import { voidAsync } from "@/lib/voidAsync";

const ICON_BUTTON = { size: "icon", variant: "ghost" } as const;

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
  updateCategoryMutation: UseMutationResult<Response, Error, { id: number; name: string }, unknown>;
  setEditingCategoryId: React.Dispatch<React.SetStateAction<number | null>>;
  deleteCategoryMutation: UseMutationResult<Response, Error, number, unknown>;
  newCategoryName: string;
  setNewCategoryName: React.Dispatch<React.SetStateAction<string>>;
  createCategoryMutation: UseMutationResult<Response, Error, string, unknown>;
}) {
  return (
    <Dialog open={manageCategoriesOpen} onOpenChange={setManageCategoriesOpen}>
      <DialogContent className="max-w-md" data-testid="dialog-manage-categories">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Layers className="h-4 w-4" /> Manage Categories
          </DialogTitle>
          <DialogDescription>Add, rename, or remove stock categories.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2 py-2 max-h-72 overflow-y-auto pe-1">
          {stockCategories.length === 0 && (
            <EmptyState title="No categories yet. Add one below." className="min-h-0 py-4" />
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
                      if (event.key === "Enter" && editingCategoryName.trim()) {
                        updateCategoryMutation.mutate({ id: category.id, name: editingCategoryName.trim() });
                      }
                      if (event.key === "Escape") {
                        setEditingCategoryId(null);
                        setEditingCategoryName("");
                      }
                    }}
                    data-testid={`input-edit-category-${category.id}`}
                  />
                  <Button
                    {...ICON_BUTTON}
                    onClick={() => {
                      if (editingCategoryName.trim()) {
                        updateCategoryMutation.mutate({ id: category.id, name: editingCategoryName.trim() });
                      }
                    }}
                    disabled={updateCategoryMutation.isPending}
                    aria-label="Save"
                    data-testid={`button-save-category-${category.id}`}
                  >
                    <Check className="h-4 w-4 text-success-soft-foreground" />
                  </Button>
                  <Button
                    {...ICON_BUTTON}
                    onClick={() => {
                      setEditingCategoryId(null);
                      setEditingCategoryName("");
                    }}
                    aria-label="Cancel"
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
                    aria-label="Edit"
                    data-testid={`button-edit-category-${category.id}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    {...ICON_BUTTON}
                    onClick={voidAsync(async () => {
                      if (await confirmDestructive("Delete")) deleteCategoryMutation.mutate(category.id);
                    })}
                    disabled={deleteCategoryMutation.isPending}
                    aria-label="Delete"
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
            placeholder="New category name..."
            value={newCategoryName}
            onChange={(event) => setNewCategoryName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && newCategoryName.trim())
                createCategoryMutation.mutate(newCategoryName.trim());
            }}
            className="flex-1"
            data-testid="input-new-category"
          />
          <Button
            onClick={() => {
              if (newCategoryName.trim()) createCategoryMutation.mutate(newCategoryName.trim());
            }}
            disabled={!newCategoryName.trim() || createCategoryMutation.isPending}
            className="gap-1.5"
            data-testid="button-add-category"
          >
            <Plus className="h-4 w-4" />
            Add
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
