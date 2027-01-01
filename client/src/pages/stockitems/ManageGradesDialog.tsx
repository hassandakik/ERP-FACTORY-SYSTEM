// Extracted from ./StockItemsDialogs.tsx
import { useForm } from "react-hook-form";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/page-state";
import { Plus, Tag } from "lucide-react";
import type { StockGrade } from "@/pages/stockitems/types";
import type { UseMutationResult } from "@tanstack/react-query";
import type { ClientErrorLike } from "@/lib/clientError";
import { EditableNameRow } from "./EditableNameRow";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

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
  const form = useForm();
  return (
    <FormDialog
      open={manageGradesOpen}
      onOpenChange={setManageGradesOpen}
      form={form}
      onSubmit={() => createGradeMutation.mutate(newGradeName.trim())}
      pending={createGradeMutation.isPending}
      submit={{
        disabled: !newGradeName.trim(),
        label: (
          <>
            <Plus className="h-4 w-4 me-1.5" />
            {t("stock-items.add")}
          </>
        ),
        pendingLabel: t("stock-items.add"),
        testId: "button-add-grade",
      }}
      title={
        <span className="flex items-center gap-2">
          <Tag className="h-4 w-4" /> {t("stock-items.manageGrades")}
        </span>
      }
      description={t("stock-items.addRenameOrRemove2")}
      contentClassName="max-w-md"
      contentTestId="dialog-manage-grades"
      onEscapeKeyDown={(event) => editingGradeId !== null && event.preventDefault()}
      cancel={{ hidden: true }}
    >
      <div className="space-y-2 py-2 max-h-72 overflow-y-auto pe-1">
        {stockGrades.length === 0 && <EmptyState title={t("stock-items.noGradesYetAdd")} className="min-h-0 py-4" />}
        {stockGrades.map((grade) => (
          <EditableNameRow
            key={grade.id}
            entry={grade}
            kind="grade"
            editing={editingGradeId === grade.id}
            draftName={editingGradeName}
            setDraftName={setEditingGradeName}
            onEdit={setEditingGradeId}
            rename={updateGradeMutation}
            remove={deleteGradeMutation}
          />
        ))}
      </div>
      <Input
        placeholder={t("stock-items.newGradeName")}
        value={newGradeName}
        onChange={(event) => setNewGradeName(event.target.value)}
        data-testid="input-new-grade"
      />
    </FormDialog>
  );
}
