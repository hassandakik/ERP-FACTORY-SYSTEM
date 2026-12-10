// Extracted from ./StockEntryHistory.tsx
import { ChevronDown, ChevronRight } from "lucide-react";
import { isCancelledError } from "@tanstack/react-query";
import { StatusBadge } from "@/components/StatusBadge";
import { HistoryWorkerPicker } from "./stockentryhistory/HistoryWorkerPicker";
import { StockEntryHistoryEditableDateCell } from "./stockentryhistory/EditableDateCell";
import { groupKey } from "./stockentryhistory/groupBaleHelpers";
import { formatDailyNum, formatHistoryTime } from "./stockentryhistory/utils";
import type { GroupRow } from "@/pages/stockentryhistory/types";
import type { useStockEntryHistoryModel } from "./StockEntryHistoryModel";
import { activationProps } from "@/lib/keyboardActivation";
import { StopRowActivation } from "@/components/StopRowActivation";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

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
        <MobileCardsTable data-mobile-card-density="compact" className="w-full text-xs">
          <thead>
            <tr className="text-muted-foreground border-b bg-muted/20">
              <td className="px-8 py-1.5 text-left w-6" />
              <th className="px-3 py-1.5 text-left">Date</th>
              <th className="px-3 py-1.5 text-left">Location</th>
              <th className="px-3 py-1.5 text-left">Product</th>
              <th className="px-3 py-1.5 text-right">Bales</th>
              <th className="px-3 py-1.5 text-right">Total kg</th>
              <th className="px-3 py-1.5 text-right">Avg kg</th>
              <th className="px-3 py-1.5">Reassign</th>
            </tr>
          </thead>
          <tbody>
            {workerGroup.groups.map((group) => {
              const key = groupKey(group);
              const groupExpanded = seh.expandedKeys.has(key + "-bales");
              return [
                <tr
                  key={key}
                  className="border-t border-border/40 hover-elevate cursor-pointer"
                  {...activationProps(() => seh.toggleExpand(key + "-bales"), { role: null })}
                  data-testid={`row-group-${key}`}
                >
                  <td className="px-8 py-1.5 text-muted-foreground">
                    {groupExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                  </td>
                  <StopRowActivation className="px-3 py-1.5" as="td">
                    <StockEntryHistoryEditableDateCell
                      dateStr={group.stockEntryDate}
                      editKey={`group-${key}`}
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
                  <td className="px-3 py-1.5">{group.locationName}</td>
                  <td className="px-3 py-1.5">
                    {group.productName || "—"}
                    {group.articleCode && <span className="ml-1 text-muted-foreground">({group.articleCode})</span>}
                  </td>
                  <td className="px-3 py-1.5 text-right font-medium">{group.baleCount}</td>
                  <td className="px-3 py-1.5 text-right">{formatDailyNum(parseFloat(group.totalWeight || "0"))}</td>
                  <td className="px-3 py-1.5 text-right">{formatDailyNum(parseFloat(group.avgWeight || "0"))}</td>
                  <StopRowActivation className="px-3 py-1.5" as="td">
                    <HistoryWorkerPicker
                      workers={seh.workers}
                      workerId={group.workerId}
                      workerName={group.workerName}
                      placeholder="Reassign…"
                      label="Reassign"
                      testId={`select-assign-worker-${key}`}
                      className="h-6 w-36 text-xs"
                      onAssign={(workerId) =>
                        applyToGroup(group, "Could not find any bales for this group.", (baleIds) =>
                          seh.bulkAssignMutation.mutate({ baleIds, workerId })
                        )
                      }
                    />
                  </StopRowActivation>
                </tr>,
                groupExpanded && (
                  <tr key={key + "-bales-detail"} className="bg-muted/20">
                    <td colSpan={8} className="px-12 py-2">
                      <MobileCardsTable data-mobile-card-density="compact" className="w-full text-xs">
                        <thead>
                          <tr className="text-muted-foreground">
                            <th className="text-left pb-1 pr-4">Reference</th>
                            <th className="text-right pb-1 pr-4">Weight (kg)</th>
                            <th className="text-left pb-1 pr-4">Status</th>
                            <th className="text-left pb-1">Finalized At</th>
                          </tr>
                        </thead>
                        <tbody>
                          {seh.isGroupBalesLoading(group) ? (
                            <tr>
                              <td colSpan={4} className="py-2 text-xs text-muted-foreground">
                                Loading bale details…
                              </td>
                            </tr>
                          ) : (
                            seh.getGroupBales(group).map((bale) => (
                              <tr
                                key={bale.id}
                                className="border-t border-border/30"
                                data-testid={`row-bale-${bale.id}`}
                              >
                                <td className="py-1 pr-4 font-mono">{bale.referenceNumber}</td>
                                <td className="py-1 pr-4 text-right">
                                  {formatDailyNum(parseFloat(bale.weightKg || "0"))}
                                </td>
                                <td className="py-1 pr-4">
                                  <StatusBadge
                                    status={bale.status}
                                    label={bale.status}
                                    showIcon={false}
                                    className="px-1.5 py-0.5 text-[11px]"
                                  />
                                </td>
                                <td className="py-1">{formatHistoryTime(bale.finalizedAt)}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </MobileCardsTable>
                    </td>
                  </tr>
                ),
              ];
            })}
          </tbody>
        </MobileCardsTable>
      </td>
    </tr>
  );
}
