import { Trash2, X, Tag, Plus, Folder, Pencil, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { useSupplierCategoriesData } from "./useSupplierCategoriesData";
import { labelled } from "../shared/factoryA11yProps";

const categoryTrigger = (id: number) => ({
  className: "h-7 w-40 text-xs",
  ...labelled("Category", `select-supplier-category-${id}`),
});

export function parseAccountValue(val: string): { type: "ledger" | "supplier"; id: number } | null {
  if (!val) return null;
  if (val.startsWith("SUP:")) return { type: "supplier", id: parseInt(val.slice(4)) };
  const n = parseInt(val);
  return isNaN(n) ? null : { type: "ledger", id: n };
}

interface AccountComboboxProps {
  value: string;
  onValueChange: (value: string) => void;
  accounts: { id: number; name: string; code?: string; accountType?: string; subType?: string }[];
  suppliers?: { id: number; name: string }[];
  placeholder?: string;
  disabled?: boolean;
  testId?: string;
}

export function AccountCombobox({
  value,
  onValueChange,
  accounts,
  suppliers,
  placeholder = "Select account",
  disabled = false,
  testId,
}: AccountComboboxProps) {
  const options = [
    ...accounts.map((account) => ({ value: String(account.id), name: account.name })),
    ...(suppliers ?? []).map((supplier) => ({ value: `SUP:${supplier.id}`, name: supplier.name })),
  ];

  return (
    <UnifiedAccountPicker
      options={options}
      value={value}
      onChange={onValueChange}
      placeholder={placeholder}
      searchPlaceholder="Search account or supplier name..."
      disabled={disabled}
      testId={testId}
      optionTestId={(key) =>
        key.startsWith("SUP:") ? `option-factory-supplier-${key.slice(4)}` : `option-ledger-account-${key}`
      }
    />
  );
}

export function SupplierCategoriesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const supplierCategoriesData = useSupplierCategoriesData(open);
  const {
    newCatName,
    setNewCatName,
    wrapAdminAction,
    AdminDialog,
    editingId,
    setEditingId,
    editingName,
    setEditingName,
    deletingId,
    setDeletingId,
    recordChanges,
    canCreateCategory,
    categories,
    fullSuppliers,
    createMutation,
    renameMutation,
    deleteMutation,
    assignMutation,
  } = supplierCategoriesData;

  const catToDelete = deletingId ? categories.find((c) => c.id === deletingId) : null;
  const supplierCountForCat = (catId: number) => fullSuppliers.filter((s) => s.supplierCategoryId === catId).length;

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!v) onClose();
        }}
      >
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Tag className="h-4 w-4" />
              Manage Supplier Categories
            </DialogTitle>
            <DialogDescription>
              Create categories to group your suppliers, then assign each supplier to a category.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto space-y-6">
            {canCreateCategory && (
              <div className="space-y-2">
                <label className="text-sm font-medium">New Category</label>
                <div className="flex gap-2">
                  <Input
                    placeholder="e.g. Cyprus, Australia…"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && newCatName.trim())
                        wrapAdminAction(() => createMutation.mutate(newCatName), "Create Category");
                    }}
                    data-testid="input-new-category-name"
                  />
                  <Button
                    onClick={() => {
                      if (newCatName.trim())
                        wrapAdminAction(() => createMutation.mutate(newCatName), "Create Category");
                    }}
                    disabled={!newCatName.trim() || createMutation.isPending}
                    data-testid="button-create-category"
                  >
                    <Plus className="h-4 w-4 me-1" />
                    Add
                  </Button>
                </div>
              </div>
            )}

            {categories.length > 0 && (
              <div className="space-y-2">
                <label className="text-sm font-medium">Categories</label>
                <div className="border rounded-md divide-y">
                  {categories.map((cat) => (
                    <div key={cat.id} className="flex items-center gap-2 px-3 py-2">
                      <Folder className="h-4 w-4 text-muted-foreground shrink-0" />
                      {editingId === cat.id ? (
                        <Input
                          autoFocus
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && editingName.trim())
                              wrapAdminAction(
                                () => renameMutation.mutate({ id: cat.id, name: editingName }),
                                "Rename Category"
                              );
                            if (e.key === "Escape") setEditingId(null);
                          }}
                          className="h-7 text-sm flex-1"
                          {...labelled("Rename", `input-rename-category-${cat.id}`)}
                        />
                      ) : (
                        <span className="flex-1 text-sm font-medium">{cat.name}</span>
                      )}
                      <span className="text-xs text-muted-foreground shrink-0">
                        {supplierCountForCat(cat.id)} supplier{supplierCountForCat(cat.id) !== 1 ? "s" : ""}
                      </span>
                      {editingId === cat.id ? (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              if (editingName.trim())
                                wrapAdminAction(
                                  () => renameMutation.mutate({ id: cat.id, name: editingName }),
                                  "Rename Category"
                                );
                            }}
                            {...labelled("Save", `button-save-rename-${cat.id}`)}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="sm" variant="ghost" aria-label="Cancel" onClick={() => setEditingId(null)}>
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </>
                      ) : (
                        recordChanges.allowed && (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setEditingId(cat.id);
                                setEditingName(cat.name);
                              }}
                              {...labelled("Rename", `button-rename-category-${cat.id}`)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setDeletingId(cat.id)}
                              {...labelled("Delete", `button-delete-category-${cat.id}`)}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-destructive" />
                            </Button>
                          </>
                        )
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {fullSuppliers.length > 0 && (
              <div className="space-y-2">
                <label className="text-sm font-medium">Assign Suppliers to Categories</label>
                <div className="border rounded-md divide-y">
                  {fullSuppliers.map((sup) => (
                    <div key={sup.id} className="flex items-center gap-3 px-3 py-2">
                      <span className="flex-1 text-sm truncate">{sup.name}</span>
                      <Select
                        disabled={!recordChanges.allowed}
                        value={sup.supplierCategoryId != null ? String(sup.supplierCategoryId) : "none"}
                        onValueChange={(val) => {
                          wrapAdminAction(
                            () =>
                              assignMutation.mutate({
                                supplierId: sup.id,
                                categoryId: val === "none" ? null : parseInt(val),
                              }),
                            "Assign Category"
                          );
                        }}
                      >
                        <SelectTrigger {...categoryTrigger(sup.id)}>
                          <SelectValue placeholder="Uncategorized" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Uncategorized</SelectItem>
                          {categories.map((cat) => (
                            <SelectItem key={cat.id} value={String(cat.id)}>
                              {cat.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <AlertDialog
            open={!!deletingId}
            onOpenChange={(open) => {
              if (!open) setDeletingId(null);
            }}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete category "{catToDelete?.name}"?</AlertDialogTitle>
                <AlertDialogDescription>
                  Suppliers in this category will become uncategorized. This cannot be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => {
                    if (deletingId) {
                      const categoryId = deletingId;
                      wrapAdminAction(() => deleteMutation.mutate(categoryId), "Delete Category");
                    }
                  }}
                >
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </DialogContent>
      </Dialog>
      {AdminDialog}
    </>
  );
}
