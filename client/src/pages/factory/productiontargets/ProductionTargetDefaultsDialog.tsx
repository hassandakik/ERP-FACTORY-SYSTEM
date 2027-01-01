import { CalendarClock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { DataTable } from "@/components/ui/data-table";

import { ProductionWorkerLinkControl } from "./ProductionWorkerLinkControl";
import { SearchField } from "@/components/ui/search-field";
import {
  useProductionTargetDefaultsDialogState,
  type ProductionTargetDefaultsDialogProps,
} from "./useProductionTargetDefaultsDialogState";
import { FormDialog } from "@/components/form-dialog/FormDialog";

function targetValue(value: string): number | null {
  if (value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function ProductionTargetDefaultsDialog({
  open,
  onOpenChange,
  rows,
  effectiveFrom,
}: ProductionTargetDefaultsDialogProps) {
  const {
    tr,
    form,
    draftDefaults,
    setDraftDefaults,
    search,
    setSearch,
    isLoading,
    changedRecords,
    visibleRows,
    updateTargetDefault,
    saveMutation,
  } = useProductionTargetDefaultsDialogState({ open, onOpenChange, rows, effectiveFrom });

  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => !saveMutation.isPending && onOpenChange(nextOpen)}
      form={form}
      title={
        <span className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-primary" />
          {tr("defaultTargets")}
        </span>
      }
      description={tr("defaultTargetsDescription")}
      // The saved targets fill the form as soon as they are read.
      resetValues={() => form.getValues()}
      onSubmit={() => saveMutation.mutateAsync()}
      submitKey="none"
      pending={saveMutation.isPending}
      submit={{
        disabled: isLoading || changedRecords.length === 0,
        label: tr("saveChanges"),
        pendingLabel: tr("saving"),
        testId: "button-save-production-defaults",
      }}
      cancel={{ label: tr("cancel"), testId: "button-cancel-production-defaults" }}
      otherErrors="caller"
      contentClassName="w-[calc(100vw-1rem)] max-w-[980px]"
      contentTestId="dialog-production-target-defaults"
    >
      <div className="flex flex-wrap items-center gap-2">
        <SearchField
          value={search}
          onValueChange={setSearch}
          placeholder={tr("searchNameCodeCategory")}
          wrapperClassName="min-w-[220px] flex-1"
          data-testid="input-production-default-search"
        />
        <Badge variant="outline">{effectiveFrom}</Badge>
        {changedRecords.length > 0 && (
          <Badge variant="secondary" data-testid="badge-production-default-changes">
            {changedRecords.length} {tr("changes")}
          </Badge>
        )}
      </div>
      <DataTable
        columns={[
          {
            id: "person",
            header: tr("person"),
            headerClassName: "min-w-[230px]",
            cell: (row) => (
              <>
                <div className="font-medium" dir="auto">
                  {row.name}
                </div>
                {row.linkGroupId != null && (row.linkedWorkers?.length ?? 0) > 1 && (
                  <div className="mt-1 text-xs text-muted-foreground" dir="auto">
                    {tr("linkedWith")}:{" "}
                    {(row.linkedWorkers ?? [])
                      .filter((member) => member.workerId !== row.personId)
                      .map((member) => member.workerName)
                      .join(", ")}
                  </div>
                )}
                <div className="mt-1.5">
                  <ProductionWorkerLinkControl
                    row={row}
                    rows={rows}
                    effectiveFrom={effectiveFrom}
                    disabled={isLoading || saveMutation.isPending || changedRecords.length > 0}
                  />
                </div>
              </>
            ),
          },
          {
            id: "category",
            header: tr("category"),
            headerClassName: "min-w-[180px]",
            cell: (row) => (
              <Input
                aria-label={`${tr("category")} ${row.name}`}
                value={draftDefaults[row.personId]?.category ?? row.defaultCategory ?? row.category}
                disabled={isLoading || saveMutation.isPending}
                onChange={(event) =>
                  setDraftDefaults((current) => ({
                    ...current,
                    [row.personId]: {
                      category: event.target.value,
                      targetBales: (current[row.personId] ?? { targetBales: row.defaultTargetBales ?? null })
                        .targetBales,
                    },
                  }))
                }
                placeholder={tr("categoryStation")}
                data-testid={`input-production-default-category-${row.personId}`}
              />
            ),
          },
          {
            id: "dailydefaulttarget",
            header: tr("dailyDefaultTarget"),
            headerClassName: "text-end w-[170px]",
            cell: (row) => (
              <NumericInput
                aria-label={`${tr("dailyDefaultTarget")} ${row.name}`}
                min="0"
                step="1"
                value={draftDefaults[row.personId]?.targetBales ?? ""}
                disabled={isLoading || saveMutation.isPending}
                onChange={(event) => updateTargetDefault(row, targetValue(event.target.value))}
                className="text-end tabular-nums"
                data-testid={`input-production-default-target-${row.personId}`}
              />
            ),
          },
        ]}
        rows={visibleRows}
        rowKey={(row) => row.personId}
        loading={isLoading}
        loadingMessage={tr("loadingStaff")}
        emptyMessage={tr("noMatchingStaff")}
        wrapperClassName="max-h-[55dvh] overflow-auto"
        cardsClassName="max-h-[55dvh] overflow-auto"
      />
    </FormDialog>
  );
}
