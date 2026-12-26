import { CalendarClock, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { DataTable } from "@/components/ui/data-table";

import { ProductionWorkerLinkControl } from "./ProductionWorkerLinkControl";
import { SearchField } from "@/components/ui/search-field";
import {
  useProductionTargetDefaultsDialogState,
  type ProductionTargetDefaultsDialogProps,
} from "./useProductionTargetDefaultsDialogState";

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
    <Dialog open={open} onOpenChange={(nextOpen) => !saveMutation.isPending && onOpenChange(nextOpen)}>
      <DialogContent
        className="flex h-[88vh] w-[calc(100vw-1rem)] max-w-[980px] flex-col gap-0 overflow-hidden p-0"
        data-testid="dialog-production-target-defaults"
      >
        <DialogHeader className="shrink-0 border-b px-5 py-4">
          <div className="flex flex-wrap items-start justify-between gap-3 pe-7">
            <div>
              <DialogTitle className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-primary" />
                {tr("defaultTargets")}
              </DialogTitle>
              <DialogDescription className="mt-1">{tr("defaultTargetsDescription")}</DialogDescription>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline">{effectiveFrom}</Badge>
              {changedRecords.length > 0 && (
                <Badge variant="secondary" data-testid="badge-production-default-changes">
                  {changedRecords.length} {tr("changes")}
                </Badge>
              )}
            </div>
          </div>
        </DialogHeader>

        <div className="shrink-0 border-b px-5 py-3">
          <SearchField
            value={search}
            onValueChange={setSearch}
            placeholder={tr("searchNameCodeCategory")}
            data-testid="input-production-default-search"
          />
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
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
            wrapperClassName="overflow-visible rounded-none border-0"
          />
        </div>

        <DialogFooter className="shrink-0 border-t px-5 py-4">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={saveMutation.isPending}
            data-testid="button-cancel-production-defaults"
          >
            {tr("cancel")}
          </Button>
          <Button
            onClick={() => saveMutation.mutate()}
            disabled={isLoading || changedRecords.length === 0 || saveMutation.isPending}
            data-testid="button-save-production-defaults"
          >
            {saveMutation.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
            {saveMutation.isPending ? tr("saving") : tr("saveChanges")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
