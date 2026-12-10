// Extracted from ./StockEntryHistory.tsx
import { ChevronDown, ChevronRight } from "lucide-react";
import { isCancelledError } from "@tanstack/react-query";
import { StatusBadge } from "@/components/StatusBadge";
import { DataTable } from "@/components/ui/data-table";
import { HistoryWorkerPicker } from "./stockentryhistory/HistoryWorkerPicker";
import { StockEntryHistoryEditableDateCell } from "./stockentryhistory/EditableDateCell";
import { groupKey } from "./stockentryhistory/groupBaleHelpers";
import { formatDailyNum, formatHistoryTime } from "./stockentryhistory/utils";
import type { GroupRow } from "@/pages/stockentryhistory/types";
import type { useStockEntryHistoryModel } from "./StockEntryHistoryModel";
import { StopRowActivation } from "@/components/StopRowActivation";

export function StockEntryHistoryWorkerEntries({
  workerGroup,
  seh,
}: {
  workerGroup: {
    workerKey: string;
    workerId: number | null;
    workerName: string | null;
    totalBales: number;
    totalWeight: number;
    groups: GroupRow[];
  };
  seh: ReturnType<typeof useStockEntryHistoryModel>;
}) {
  async function applyToGroup(group: GroupRow, emptyMessage: string, apply: (ids: number[]) => void) {
    try {
      const ids = await seh.resolveGroupBaleIds(group);
      if (ids.length) apply(ids);
      else seh.toast({ title: emptyMessage, variant: "destructive" });
    } catch (error) {
      if (isCancelledError(error) || (error instanceof Error && error.name === "AbortError")) return;
      seh.toast({ title: "Could not load current group bales. Try again.", variant: "destructive" });
    }
  }

  return (
    <tr className="bg-muted/10">
      <td colSpan={7} className="px-0 py-0">
        <DataTable
          className="text-xs"
          wrapperClassName="rounded-none border-0"
          columns={[
            {
              id: "toggle",
              header: "",
              label: "Expand",
              phone: "hidden",
              className: "w-6 text-muted-foreground",
              cell: (group) =>
                seh.expandedKeys.has(groupKey(group) + "-bales") ? (
                  <ChevronDown className="w-3 h-3" />
                ) : (
                  <ChevronRight className="w-3 h-3 rtl:-scale-x-100" />
                ),
            },
            {
              id: "date",
              header: "Date",
              cell: (group) => (
                <StopRowActivation>
                  <StockEntryHistoryEditableDateCell
                    dateStr={group.stockEntryDate}
                    editKey={`group-${groupKey(group)}`}
                    editingDateKey={seh.editingDateKey}
                    setEditingDateKey={seh.setEditingDateKey}
                    formatDisplayDate={seh.formatDisplayDate}
                    onSave={(newDate) =>
                      applyToGroup(group, "No bales found", (ids) =>
                        seh.updateDateMutation.mutate({ ids, stockEntryDate: newDate })
                      )
                    }
                  />
                </StopRowActivation>
              ),
            },
            { id: "location", header: "Location", cell: (group) => group.locationName },
            {
              id: "product",
              header: "Product",
              cell: (group) => (
                <>
                  {group.productName || "—"}
                  {group.articleCode && <span className="ms-1 text-muted-foreground">({group.articleCode})</span>}
                </>
              ),
            },
            { id: "bales", header: "Bales", numeric: true, className: "font-medium", cell: (group) => group.baleCount },
            {
              id: "total",
              header: "Total kg",
              numeric: true,
              cell: (group) => formatDailyNum(parseFloat(group.totalWeight || "0")),
            },
            {
              id: "avg",
              header: "Avg kg",
              numeric: true,
              cell: (group) => formatDailyNum(parseFloat(group.avgWeight || "0")),
            },
            {
              id: "reassign",
              header: "Reassign",
              phone: "actions",
              cell: (group) => (
                <StopRowActivation>
                  <HistoryWorkerPicker
                    workers={seh.workers}
                    workerId={group.workerId}
                    workerName={group.workerName}
                    placeholder="Reassign…"
                    label="Reassign"
                    testId={`select-assign-worker-${groupKey(group)}`}
                    className="h-6 w-36 text-xs"
                    onAssign={(workerId) =>
                      applyToGroup(group, "Could not find any bales for this group.", (baleIds) =>
                        seh.bulkAssignMutation.mutate({ baleIds, workerId })
                      )
                    }
                  />
                </StopRowActivation>
              ),
            },
          ]}
          rows={workerGroup.groups}
          rowKey={(group) => groupKey(group)}
          onRowClick={(group) => seh.toggleExpand(groupKey(group) + "-bales")}
          rowProps={(group) => ({ "data-testid": `row-group-${groupKey(group)}`, className: "hover-elevate" })}
          renderRowDetail={(group) =>
            seh.expandedKeys.has(groupKey(group) + "-bales") ? <GroupBales group={group} seh={seh} /> : null
          }
        />
      </td>
    </tr>
  );
}

function GroupBales({ group, seh }: { group: GroupRow; seh: ReturnType<typeof useStockEntryHistoryModel> }) {
  return (
    <div className="px-10 py-1">
      <DataTable
        className="text-xs"
        loading={seh.isGroupBalesLoading(group)}
        loadingMessage="Loading bale details…"
        columns={[
          { id: "reference", header: "Reference", className: "font-mono", cell: (bale) => bale.referenceNumber },
          {
            id: "weight",
            header: "Weight (kg)",
            numeric: true,
            cell: (bale) => formatDailyNum(parseFloat(bale.weightKg || "0")),
          },
          {
            id: "status",
            header: "Status",
            cell: (bale) => (
              <StatusBadge
                status={bale.status}
                label={bale.status}
                showIcon={false}
                className="px-1.5 py-0.5 text-[11px]"
              />
            ),
          },
          { id: "finalized", header: "Finalized At", cell: (bale) => formatHistoryTime(bale.finalizedAt) },
        ]}
        rows={seh.isGroupBalesLoading(group) ? [] : seh.getGroupBales(group)}
        rowKey={(bale) => bale.id}
        rowProps={(bale) => ({ "data-testid": `row-bale-${bale.id}` })}
      />
    </div>
  );
}
