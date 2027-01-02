// Extracted from ./StockEntryHistory.tsx
import { ChevronDown, ChevronRight } from "lucide-react";
import { isCancelledError } from "@tanstack/react-query";
import { StatusBadge } from "@/components/StatusBadge";
import { DataTable } from "@/components/ui/data-table";
import { HistoryWorkerPicker } from "./HistoryWorkerPicker";
import { StockEntryHistoryEditableDateCell } from "./EditableDateCell";
import { groupKey } from "./groupBaleHelpers";
import { formatDailyNum, formatHistoryTime } from "./utils";
import type { GroupRow } from "@/pages/stockentryhistory/types";
import type { useStockEntryHistoryModel } from "./StockEntryHistoryModel";
import { StopRowActivation } from "@/components/StopRowActivation";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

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
  const { t } = useModuleTranslation(stockItemsCatalog);
  async function applyToGroup(group: GroupRow, emptyMessage: string, apply: (ids: number[]) => void) {
    try {
      const ids = await seh.resolveGroupBaleIds(group);
      if (ids.length) apply(ids);
      else seh.toast({ title: emptyMessage, variant: "destructive" });
    } catch (error) {
      if (isCancelledError(error) || (error instanceof Error && error.name === "AbortError")) return;
      seh.toast({ title: t("stock-items.couldNotLoadCurrent"), variant: "destructive" });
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
              label: t("stock-items.expand"),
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
              header: t("stock-items.date"),
              cell: (group) => (
                <StopRowActivation>
                  <StockEntryHistoryEditableDateCell
                    entry={group}
                    editKey={`group-${groupKey(group)}`}
                    editingDateKey={seh.editingDateKey}
                    setEditingDateKey={seh.setEditingDateKey}
                    formatDisplayDate={seh.formatDisplayDate}
                    onSave={voidAsync((newDate) =>
                      applyToGroup(group, t("stock-items.noBalesFound"), (ids) =>
                        seh.updateDateMutation.mutate({ ids, stockEntryDate: newDate })
                      )
                    )}
                  />
                </StopRowActivation>
              ),
            },
            { id: "location", header: t("stock-items.location2"), cell: (group) => group.locationName },
            {
              id: "product",
              header: t("stock-items.product"),
              cell: (group) => (
                <>
                  {group.productName || "—"}
                  {group.articleCode && <span className="ms-1 text-muted-foreground">({group.articleCode})</span>}
                </>
              ),
            },
            {
              id: "bales",
              header: t("stock-items.bales"),
              numeric: true,
              className: "font-medium",
              cell: (group) => group.baleCount,
            },
            {
              id: "total",
              header: t("stock-items.totalKg"),
              numeric: true,
              cell: (group) => formatDailyNum(parseFloat(group.totalWeight || "0")),
            },
            {
              id: "avg",
              header: t("stock-items.avgKg"),
              numeric: true,
              cell: (group) => formatDailyNum(parseFloat(group.avgWeight || "0")),
            },
            {
              id: "reassign",
              header: t("stock-items.reassign"),
              phone: "actions",
              cell: (group) => (
                <StopRowActivation>
                  <GroupWorkerPicker applyToGroup={applyToGroup} group={group} seh={seh} />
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
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <div className="px-10 py-1">
      <DataTable
        className="text-xs"
        loading={seh.isGroupBalesLoading(group)}
        loadingMessage={t("stock-items.loadingBaleDetails")}
        columns={[
          {
            id: "reference",
            header: t("stock-items.reference"),
            className: "font-mono",
            cell: (bale) => bale.referenceNumber,
          },
          {
            id: "weight",
            header: t("stock-items.weightKg"),
            numeric: true,
            cell: (bale) => formatDailyNum(parseFloat(bale.weightKg || "0")),
          },
          {
            id: "status",
            header: t("stock-items.status"),
            cell: (bale) => (
              <StatusBadge
                status={bale.status}
                label={bale.status}
                showIcon={false}
                className="px-1.5 py-0.5 text-[11px]"
              />
            ),
          },
          {
            id: "finalized",
            header: t("stock-items.finalizedAt"),
            cell: (bale) => formatHistoryTime(bale.finalizedAt),
          },
        ]}
        rows={seh.isGroupBalesLoading(group) ? [] : seh.getGroupBales(group)}
        rowKey={(bale) => bale.id}
        rowProps={(bale) => ({ "data-testid": `row-bale-${bale.id}` })}
      />
    </div>
  );
}

function GroupWorkerPicker({
  applyToGroup,
  group,
  seh,
}: {
  applyToGroup: (group: GroupRow, emptyMessage: string, apply: (ids: number[]) => void) => Promise<void>;
  group: NoInfer<GroupRow>;
  seh: ReturnType<typeof useStockEntryHistoryModel>;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  if (group.canEditDate === false) return <span>{group.workerName ?? "—"}</span>;
  return (
    <HistoryWorkerPicker
      workers={seh.workers}
      workerId={group.workerId}
      workerName={group.workerName}
      placeholder={t("stock-items.reassign2")}
      label={t("stock-items.reassign")}
      testId={`select-assign-worker-${groupKey(group)}`}
      className="h-6 w-36 text-xs"
      onAssign={voidAsync((workerId) =>
        applyToGroup(group, t("stock-items.couldNotFindAny"), (baleIds) =>
          seh.bulkAssignMutation.mutate({ baleIds, workerId })
        )
      )}
    />
  );
}
