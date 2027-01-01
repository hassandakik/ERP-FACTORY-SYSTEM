// Extracted from ./StockItemsDialogs.tsx
import { useForm } from "react-hook-form";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/page-state";
import { Layers, Plus } from "lucide-react";
import type { StockCategory } from "@/pages/stockitems/types";
import type { UseMutationResult } from "@tanstack/react-query";
import type { ClientErrorLike } from "@/lib/clientError";
import { EditableNameRow } from "./EditableNameRow";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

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
  const form = useForm();
  return (
    <FormDialog
      open={manageCategoriesOpen}
      onOpenChange={setManageCategoriesOpen}
      form={form}
      onSubmit={() => createCategoryMutation.mutate(newCategoryName.trim())}
      pending={createCategoryMutation.isPending}
      submit={{
        disabled: !newCategoryName.trim(),
        label: (
          <>
            <Plus className="h-4 w-4 me-1.5" />
            {t("stock-items.add")}
          </>
        ),
        pendingLabel: t("stock-items.add"),
        testId: "button-add-category",
      }}
      title={
        <span className="flex items-center gap-2">
          <Layers className="h-4 w-4" /> {t("stock-items.manageCategories")}
        </span>
      }
      description={t("stock-items.addRenameOrRemove")}
      contentClassName="max-w-md"
      contentTestId="dialog-manage-categories"
      onEscapeKeyDown={(event) => editingCategoryId !== null && event.preventDefault()}
      cancel={{ hidden: true }}
    >
      <div className="space-y-2 py-2 max-h-72 overflow-y-auto pe-1">
        {stockCategories.length === 0 && (
          <EmptyState title={t("stock-items.noCategoriesYetAdd")} className="min-h-0 py-4" />
        )}
        {stockCategories.map((category) => (
          <EditableNameRow
            key={category.id}
            entry={category}
            kind="category"
            editing={editingCategoryId === category.id}
            draftName={editingCategoryName}
            setDraftName={setEditingCategoryName}
            onEdit={setEditingCategoryId}
            rename={updateCategoryMutation}
            remove={deleteCategoryMutation}
          />
        ))}
      </div>
      <Input
        placeholder={t("stock-items.newCategoryName")}
        value={newCategoryName}
        onChange={(event) => setNewCategoryName(event.target.value)}
        data-testid="input-new-category"
      />
    </FormDialog>
  );
}
