// One row of the supplier categories dialog: rename, cancel and delete controls for a category.
import { Trash2, X, Folder, Pencil, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { useSupplierCategoriesData } from "./useSupplierCategoriesData";
import { labelled } from "../shared/factoryA11yProps";

type SupplierCategoriesData = ReturnType<typeof useSupplierCategoriesData>;

export function SupplierCategoryRow({
  cat,
  data,
  supplierCount,
}: {
  cat: SupplierCategoriesData["categories"][number];
  data: SupplierCategoriesData;
  supplierCount: number;
}) {
  const { editingId, setEditingId, editingName, setEditingName, recordChanges, renameMutation, wrapAdminAction } = data;
  return (
    <div className="flex items-center gap-2 px-3 py-2">
      <Folder className="h-4 w-4 text-muted-foreground shrink-0" />
      {editingId === cat.id ? (
        <Input
          autoFocus
          value={editingName}
          onChange={(e) => setEditingName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && editingName.trim())
              wrapAdminAction(() => renameMutation.mutate({ id: cat.id, name: editingName }), "Rename Category");
            if (e.key === "Escape") setEditingId(null);
          }}
          className="h-7 text-sm flex-1"
          {...labelled("Rename", `input-rename-category-${cat.id}`)}
        />
      ) : (
        <span className="flex-1 text-sm font-medium">{cat.name}</span>
      )}
      <span className="text-xs text-muted-foreground shrink-0">
        {supplierCount} supplier{supplierCount !== 1 ? "s" : ""}
      </span>
      {editingId === cat.id ? (
        <CategoryRenameActions cat={cat} data={data} />
      ) : (
        recordChanges.allowed && <CategoryRowActions cat={cat} data={data} />
      )}
    </div>
  );
}

type CategoryActionProps = { cat: SupplierCategoriesData["categories"][number]; data: SupplierCategoriesData };

function CategoryRenameActions({ cat, data }: CategoryActionProps) {
  const { editingName, setEditingId, renameMutation, wrapAdminAction } = data;
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          if (editingName.trim())
            wrapAdminAction(() => renameMutation.mutate({ id: cat.id, name: editingName }), "Rename Category");
        }}
        {...labelled("Save", `button-save-rename-${cat.id}`)}
      >
        <Check className="h-3.5 w-3.5" />
      </Button>
      <Button size="sm" variant="ghost" aria-label="Cancel" onClick={() => setEditingId(null)}>
        <X className="h-3.5 w-3.5" />
      </Button>
    </>
  );
}

function CategoryRowActions({ cat, data }: CategoryActionProps) {
  const { setEditingId, setEditingName, setDeletingId } = data;
  return (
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
  );
}
