import { useOptionalCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { scheduledColumns } from "../shippingColumnRules";
/** Scheduled containers — a separate company-scoped schedule above container availability. */
import { Button } from "@/components/ui/button";
import { ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import { useScheduledContainersTableState } from "./useScheduledContainersTableState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";
import { DataTable } from "@/components/ui/data-table";
import { draftFields, scheduleColumns, scheduleRowProps, scheduleRows } from "./editableScheduleColumns";
import { type ScheduledRow } from "./ScheduledContainersTableModel";

const EMPTY_DRAFT = { date: "", shippingCompany: "", scheduledContainers: "", note: "", details: "" };

export function ScheduledContainersTable() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const model = useScheduledContainersTableState();
  const { editing } = model;
  const selectedCompany = useOptionalCompany()?.selectedCompany;
  const resolveCanFilter = () => !model.isLoading && !model.isError && !model.adding && !editing;
  const canFilter = resolveCanFilter();
  const rules = useToolbarColumnRules(
    canFilter ? model.activeRows : [],
    scheduledColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, canFilter]),
    "shipping-scheduled",
    t("factory-loading.scheduledContainerFilters")
  );
  const shown = canFilter ? rules.filteredRows : model.activeRows;
  const renderChevronRight = () => (
    <div className={`flex items-center justify-between px-4 py-3 bg-muted/20 ${model.expanded ? "border-b" : ""}`}>
      <ScheduledContainersSection model={model} />
      {model.canAddRow && (
        <Button
          size="sm"
          onClick={() => {
            model.setExpanded(true);
            model.setAdding(true);
          }}
          disabled={model.adding}
          data-testid="button-add-scheduled"
        >
          <Plus className="h-3.5 w-3.5 me-1" /> {t("factory-loading.addRow")}
        </Button>
      )}
    </div>
  );
  return (
    <div className="space-y-3">
      <div className="rounded-md border overflow-hidden">
        {renderChevronRight()}
        {model.expanded && (
          <div className="overflow-x-auto">
            <div className="px-3 pt-2">{rules.controls}</div>
            <DataTable
              className="text-xs"
              wrapperClassName="rounded-none border-0"
              columns={scheduledContainerColumns(model, t)}
              rows={scheduleRows(shown, model.canAddRow && model.adding)}
              rowKey={(row) => (row.kind === "entry" ? row.entry.id : "add")}
              rowProps={(row) =>
                scheduleRowProps(row, {
                  editingId: model.recordChanges.allowed ? (editing?.id ?? null) : null,
                  startEdit: model.recordChanges.allowed ? model.startEdit : undefined,
                  testId: "row-scheduled",
                })
              }
              loading={model.isLoading}
              loadingMessage={t("factory-loading.loading3")}
              error={model.isError && model.activeRows.length === 0 && !model.adding}
              errorMessage={
                <>
                  {t("factory-loading.couldNotLoadScheduled")}
                  <Button size="sm" variant="outline" className="ms-3" onClick={() => void model.refetch()}>
                    {t("factory-loading.retry")}
                  </Button>
                </>
              }
              emptyMessage={
                model.activeRows.length === 0
                  ? t("factory-loading.noActiveRowsClick")
                  : t("factory-loading.noScheduledRowsMatch")
              }
            />
          </div>
        )}
      </div>
    </div>
  );
}

function ScheduledContainersSection({ model }: { model: ReturnType<typeof useScheduledContainersTableState> }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <button
      type="button"
      className="flex flex-1 items-center gap-2 text-start text-sm font-medium text-muted-foreground hover:text-foreground"
      onClick={() => model.setExpanded((value) => !value)}
      aria-expanded={model.expanded}
      data-testid="button-toggle-scheduled"
    >
      {model.expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />}
      <span>{t("factory-loading.scheduledContainers")}</span>
      <span className="text-xs text-muted-foreground">({model.activeRows.length})</span>
    </button>
  );
}

type ScheduledModel = ReturnType<typeof useScheduledContainersTableState>;

function scheduledContainerColumns(model: ScheduledModel, t: typeof factoryLoadingText) {
  const { editing } = model;
  return scheduleColumns<ScheduledRow>({
    t,
    testId: "scheduled",
    countLabel: t("factory-loading.scheduledContainers"),
    count: (row) => row.scheduledContainers,
    editingId: editing?.id ?? null,
    editDraft:
      model.recordChanges.allowed && editing
        ? {
            ...draftFields(editing, model.setEditing, {
              value: editing.scheduledContainers,
              onChange: (scheduledContainers) => model.setEditing({ ...editing, scheduledContainers }),
            }),
            onKeyDown: model.handleEditKey,
            onSave: () => model.saveMutation.mutate(editing),
            saveDisabled: model.saveMutation.isPending,
            onCancel: () => model.setEditing(null),
          }
        : null,
    newDraft: {
      ...draftFields(model.newRow, model.setNewRow, {
        value: model.newRow.scheduledContainers,
        onChange: (scheduledContainers) => model.setNewRow({ ...model.newRow, scheduledContainers }),
      }),
      onKeyDown: model.handleAddKey,
      onSave: () => model.addMutation.mutate(),
      saveDisabled: model.addMutation.isPending || !model.newRow.date || !model.newRow.shippingCompany.trim(),
      onCancel: () => {
        model.setAdding(false);
        model.setNewRow(EMPTY_DRAFT);
      },
    },
    actions: (row) => {
      if (!model.recordChanges.allowed) return null;
      return (
        <div className="flex items-center justify-end gap-1">
          <Button
            aria-label={t("factory-loading.delete")}
            size="icon"
            variant="ghost"
            onClick={(e) => {
              e.stopPropagation();
              model.deleteMutation.mutate(row.id);
            }}
            disabled={model.deleteMutation.isPending}
            data-testid={`button-scheduled-delete-${row.id}`}
          >
            <Trash2 className="h-3.5 w-3.5 text-destructive" />
          </Button>
        </div>
      );
    },
  });
}
