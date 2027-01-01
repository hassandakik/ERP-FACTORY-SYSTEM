import type { AvailRow } from "@/pages/factory/factoryshippingcontainers/types";
// Columns of the editable availability table (./ShippingAvailabilityTable.tsx).
import { confirmDestructive } from "@/components/ConfirmHost";
import { Button } from "@/components/ui/button";
import { Archive, Trash2 } from "lucide-react";
import { useShippingAvailabilityTableState } from "./useShippingAvailabilityTableState";
import { voidAsync } from "@/lib/voidAsync";
import { factoryLoadingText, factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";
import { draftFields, scheduleColumns } from "./editableScheduleColumns";
import { useModuleTranslation } from "@/i18n/moduleCatalog";

const EMPTY_DRAFT = { date: "", shippingCompany: "", availableContainers: "", note: "", details: "" };

type AvailabilityState = ReturnType<typeof useShippingAvailabilityTableState>;

export function editableAvailabilityColumns(
  {
    addMutation,
    archiveMutation,
    deleteMutation,
    editing,
    handleAddKey,
    handleEditKey,
    newRow,
    recordChanges,
    saveMutation,
    setAdding,
    setEditing,
    setNewRow,
  }: AvailabilityState,
  t: typeof factoryLoadingText
) {
  return scheduleColumns<AvailRow>({
    t,
    testId: "avail",
    countLabel: t("factory-loading.availableContainers"),
    count: (row) => row.availableContainers,
    editingId: editing?.id ?? null,
    editDraft:
      recordChanges.allowed && editing
        ? {
            ...draftFields(editing, setEditing, {
              value: editing.availableContainers,
              onChange: (availableContainers) => setEditing({ ...editing, availableContainers }),
            }),
            onKeyDown: handleEditKey,
            onSave: () => saveMutation.mutate(editing),
            saveDisabled: saveMutation.isPending,
            onCancel: () => setEditing(null),
          }
        : null,
    newDraft: {
      ...draftFields(newRow, setNewRow, {
        value: newRow.availableContainers,
        onChange: (availableContainers) => setNewRow({ ...newRow, availableContainers }),
      }),
      onKeyDown: handleAddKey,
      onSave: () => addMutation.mutate(),
      saveDisabled: addMutation.isPending || !newRow.date || !newRow.shippingCompany.trim(),
      onCancel: () => {
        setAdding(false);
        setNewRow(EMPTY_DRAFT);
      },
    },
    actions: (row) => {
      if (!recordChanges.allowed) return null;
      return <AvailabilityRowActions row={row} archiveMutation={archiveMutation} deleteMutation={deleteMutation} />;
    },
  });
}

function AvailabilityRowActions({
  row,
  archiveMutation,
  deleteMutation,
}: { row: AvailRow } & Pick<AvailabilityState, "archiveMutation" | "deleteMutation">) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="flex items-center justify-end gap-1">
      <Button
        size="sm"
        variant="ghost"
        onClick={(e) => {
          e.stopPropagation();
          archiveMutation.mutate({ id: row.id, archived: true });
        }}
        disabled={archiveMutation.isPending}
        title={t("factory-loading.archiveThisAvailabilityRow")}
        data-testid={`button-avail-archive-${row.id}`}
      >
        <Archive className="h-3.5 w-3.5 me-1" /> {t("factory-loading.archive")}
      </Button>
      <Button
        size="icon"
        variant="ghost"
        onClick={voidAsync(async (e) => {
          e.stopPropagation();
          if (await confirmDestructive(t("factory-loading.delete"))) deleteMutation.mutate(row.id);
        })}
        disabled={deleteMutation.isPending}
        aria-label={t("factory-loading.delete")}
        data-testid={`button-avail-delete-${row.id}`}
      >
        <Trash2 className="h-3.5 w-3.5 text-destructive" />
      </Button>
    </div>
  );
}
