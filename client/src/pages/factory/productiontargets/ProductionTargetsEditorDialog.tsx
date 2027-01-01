import { SlidersHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ProductionWorkerLinkControl } from "./ProductionWorkerLinkControl";
import type { ProductionRow } from "../factoryProductionTargetsModel";
import { SearchField } from "@/components/ui/search-field";
import {
  useProductionTargetsEditorDialogState,
  type ProductionTargetsEditorDialogProps,
} from "./useProductionTargetsEditorDialogState";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { FormDialog } from "@/components/form-dialog/FormDialog";

function targetValue(value: string): number | null {
  if (value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function ProductionTargetsEditorDialog({
  open,
  onOpenChange,
  rows,
  periodType,
  periodStart,
  periodEnd,
  finalized,
}: ProductionTargetsEditorDialogProps) {
  const {
    tr,
    form,
    draftRows,
    search,
    setSearch,
    categoryFilter,
    setCategoryFilter,
    changedCount,
    categoryOptions,
    visibleRows,
    updateRow,
    saveMutation,
    busy,
    canManageLinks,
  } = useProductionTargetsEditorDialogState({
    open,
    onOpenChange,
    rows,
    periodType,
    periodStart,
    periodEnd,
    finalized,
  });

  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => !busy && onOpenChange(nextOpen)}
      form={form}
      title={
        <span className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-primary" />
          {tr("editTargets")}
        </span>
      }
      description={tr("productionEditorDescription")}
      // The page's rows fill the form when the window opens.
      resetValues={() => form.getValues()}
      onSubmit={() => saveMutation.mutateAsync()}
      submitKey="none"
      pending={saveMutation.isPending}
      submit={{
        disabled: finalized || changedCount === 0 || draftRows.length === 0,
        label: tr("saveChanges"),
        pendingLabel: tr("saving"),
        testId: "button-save-production-editor",
      }}
      cancel={{ label: tr("cancel"), testId: "button-cancel-production-editor" }}
      otherErrors="caller"
      contentClassName="w-[calc(100vw-1rem)] max-w-[1180px]"
      contentTestId="dialog-production-targets-editor"
      extraActions={
        <div className="me-auto text-xs text-muted-foreground">
          {finalized ? tr("productionLockedDetail") : tr("editorChangesSaveTogether")}
        </div>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <SearchField
          value={search}
          onValueChange={setSearch}
          placeholder={tr("searchNameCodeCategory")}
          wrapperClassName="min-w-[220px] flex-1"
          data-testid="input-production-editor-search"
        />
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="w-full sm:w-[190px]" data-testid="select-production-editor-category">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">{tr("allCategories")}</SelectItem>
            {categoryOptions.map((category) => (
              <SelectItem key={category} value={category}>
                {category}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Badge variant="outline">{periodStart === periodEnd ? periodStart : `${periodStart} — ${periodEnd}`}</Badge>
        {changedCount > 0 && (
          <Badge variant="secondary" data-testid="badge-production-editor-changes">
            {changedCount} {tr("changes")}
          </Badge>
        )}
      </div>

      <datalist id="production-editor-category-options">
        {categoryOptions.map((category) => (
          <option key={category} value={category} />
        ))}
      </datalist>

      <DataTable
        columns={editorColumns({
          tr,
          draftRows,
          linkFrom: periodType === "daily" ? periodStart : null,
          linksDisabled: !canManageLinks || busy,
          disabled: finalized || busy,
          updateRow,
        })}
        rows={visibleRows}
        rowKey={(row) => row.personId}
        rowProps={(row) => ({ className: row.active ? undefined : "opacity-60" })}
        emptyMessage={tr("noMatchingStaff")}
        wrapperClassName="max-h-[55dvh] overflow-auto"
        cardsClassName="max-h-[55dvh] overflow-auto"
      />
    </FormDialog>
  );
}

type EditorState = ReturnType<typeof useProductionTargetsEditorDialogState>;

function editorColumns({
  tr,
  draftRows,
  linkFrom,
  linksDisabled,
  disabled,
  updateRow,
}: Pick<EditorState, "tr" | "draftRows" | "updateRow"> & {
  /** The day links start from; null for a week or month, where links are not edited. */
  linkFrom: string | null;
  linksDisabled: boolean;
  disabled: boolean;
}): DataTableColumn<ProductionRow>[] {
  return [
    {
      id: "person",
      header: tr("person"),
      headerClassName: "sm:min-w-[300px]",
      phone: "title",
      cell: (row) => (
        <>
          <PersonName row={row} tr={tr} />
          {linkFrom !== null && (
            <div className="mt-1.5">
              <ProductionWorkerLinkControl
                row={row}
                rows={draftRows}
                effectiveFrom={linkFrom}
                disabled={linksDisabled}
              />
            </div>
          )}
        </>
      ),
    },
    ...editableColumns({ tr, disabled, updateRow }),
    {
      id: "produced",
      header: tr("produced"),
      headerClassName: "w-[120px]",
      className: "font-semibold tabular-nums",
      align: "end",
      cell: (row) => row.producedBales ?? 0,
    },
    {
      id: "status",
      header: tr("status"),
      headerClassName: "w-[130px]",
      cell: (row) => (
        <Badge variant="outline">
          {tr(row.status === "Absent" ? "absent" : row.status === "New" ? "new" : "present")}
        </Badge>
      ),
    },
  ];
}

/** What the office types for each worker: the station and the target. */
function editableColumns({
  tr,
  disabled,
  updateRow,
}: Pick<EditorState, "tr" | "updateRow"> & { disabled: boolean }): DataTableColumn<ProductionRow>[] {
  return [
    {
      id: "category",
      header: tr("category"),
      headerClassName: "min-w-[220px]",
      cell: (row) => (
        <Input
          aria-label={`${tr("category")} ${row.name}`}
          value={row.category}
          disabled={disabled}
          onChange={(event) => updateRow(row.personId, { category: event.target.value })}
          placeholder={tr("categoryStation")}
          list="production-editor-category-options"
          data-testid={`input-production-category-${row.personId}`}
        />
      ),
    },
    {
      id: "target",
      header: tr("target"),
      headerClassName: "w-[130px]",
      align: "end",
      cell: (row) => (
        <NumericInput
          aria-label={`${tr("target")} ${row.name}`}
          min="0"
          step="1"
          value={row.targetBales ?? ""}
          disabled={disabled}
          onChange={(event) => updateRow(row.personId, { targetBales: targetValue(event.target.value) })}
          className="text-end tabular-nums"
          data-testid={`input-production-target-${row.personId}`}
        />
      ),
    },
  ];
}

/** The person, whether they still work here, and who shares their table. */
function PersonName({ row, tr }: { row: ProductionRow; tr: EditorState["tr"] }) {
  const linkedPartners = (row.linkedWorkers ?? []).filter((member) => member.workerId !== row.personId);
  return (
    <>
      <div className="font-medium" dir="auto">
        {row.name}
      </div>
      {!row.active && (
        <Badge variant="outline" className="mt-1 h-5 px-1.5 text-[11px]">
          {tr("inactive")}
        </Badge>
      )}
      {row.linkGroupId != null && linkedPartners.length > 0 && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <Badge variant="secondary" className="gap-1 text-[11px] font-normal">
            <span dir="auto">
              {tr("linkedWith")}: {linkedPartners.map((member) => member.workerName).join(", ")}
            </span>
          </Badge>
        </div>
      )}
    </>
  );
}
