import { Check, Lock, Pencil, Loader2, Shuffle, Trash2, Unlock, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ContainerPlannerReconciliation } from "./ContainerPlannerReconciliation";
import { ContainerPlannerBaleAssignment } from "./ContainerPlannerBaleAssignment";
import { ContainerPlannerCustomerAllocation } from "./ContainerPlannerCustomerAllocation";
import { ContainerPlannerShipments } from "./ContainerPlannerShipments";
import { ContainerPlannerOptimizer } from "./ContainerPlannerOptimizer";
import { formatCount as formatQty } from "@/lib/formatNumber";
import { type Props } from "./ContainerPlannerSavedPlansTypes";
import { useContainerPlannerSavedPlansState } from "./useContainerPlannerSavedPlansState";
import {
  ContainerPlannerSavedPlansSection,
  ContainerPlannerSavedPlansSection2,
} from "./ContainerPlannerSavedPlansSection";
import { ContainerPlannerSavedPlansSection1 } from "./ContainerPlannerSavedPlansSection1";
import { ContainerPlannerSavedPlansSection3 } from "./ContainerPlannerSavedPlansSection3";

export function ContainerPlannerSavedPlans(props: Props) {
  const {
    confirmDelete,
    deleteMutation,
    detail,
    detailQuery,
    invalidatePlanner,
    isBusy,
    lineLookup,
    lockMutation,
    moveDestinationId,
    moveMutation,
    moveQty,
    moveSource,
    planName,
    plansQuery,
    previewTotal,
    productRows,
    rebalanceMutation,
    renameMutation,
    renameValue,
    saveMutation,
    selectedPlanId,
    setConfirmDelete,
    setMoveDestinationId,
    setMoveQty,
    setMoveSource,
    setPlanName,
    setRenameValue,
    setSelectedPlanId,
    unlockedDestinations,
  } = useContainerPlannerSavedPlansState(props);

  return (
    <div className="space-y-4" data-testid="container-planner-phase-2">
      <ContainerPlannerSavedPlansSection2
        planName={planName}
        previewTotal={previewTotal}
        saveMutation={saveMutation}
        setPlanName={setPlanName}
      />

      <ContainerPlannerSavedPlansSection
        plansQuery={plansQuery}
        selectedPlanId={selectedPlanId}
        setConfirmDelete={setConfirmDelete}
        setMoveSource={setMoveSource}
        setSelectedPlanId={setSelectedPlanId}
      />

      {selectedPlanId != null && (
        <div className="rounded-lg border bg-background p-3">
          {detailQuery.isLoading ? (
            <div className="flex min-h-32 items-center justify-center text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading plan…
            </div>
          ) : detailQuery.isError ? (
            <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              {(detailQuery.error as Error)?.message || "Could not load plan."}
            </div>
          ) : detail ? (
            <div className="space-y-4">
              <div className="flex flex-col justify-between gap-3 xl:flex-row xl:items-start">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-base font-semibold">{detail.name}</h3>
                    <Badge variant="secondary">{detail.status}</Badge>
                    <Badge variant="outline">rev {detail.revision}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {detail.containers.length} containers · {formatQty(detail.totalPlanned)} planned bales ·{" "}
                    {detail.lockedCount} locked
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isBusy || detail.containers.length === 0}
                    onClick={() => rebalanceMutation.mutate(detail.id)}
                    data-testid="button-rebalance-container-plan"
                  >
                    {rebalanceMutation.isPending ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Shuffle className="mr-2 h-4 w-4" />
                    )}
                    Rebalance Unlocked
                  </Button>
                  {!confirmDelete ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={() => setConfirmDelete(true)}
                      data-testid="button-delete-container-plan"
                    >
                      <Trash2 className="mr-2 h-4 w-4" />
                      Delete
                    </Button>
                  ) : (
                    <>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={deleteMutation.isPending}
                        onClick={() => deleteMutation.mutate(detail.id)}
                        data-testid="button-confirm-delete-container-plan"
                      >
                        <Check className="mr-2 h-4 w-4" />
                        Confirm Delete
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>
                        <X className="mr-2 h-4 w-4" />
                        Cancel
                      </Button>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Input
                  value={renameValue}
                  onChange={(event) => setRenameValue(event.target.value)}
                  className="h-9 max-w-md"
                  maxLength={120}
                  data-testid="input-rename-container-plan"
                />
                <Button
                  size="sm"
                  variant="outline"
                  disabled={renameMutation.isPending || !renameValue.trim() || renameValue.trim() === detail.name}
                  onClick={() => renameMutation.mutate({ planId: detail.id, name: renameValue.trim() })}
                  data-testid="button-rename-container-plan"
                >
                  <Pencil className="mr-2 h-4 w-4" />
                  Save Name
                </Button>
              </div>

              <ContainerPlannerReconciliation planId={detail.id} onPlanChanged={() => invalidatePlanner(detail.id)} />

              <ContainerPlannerBaleAssignment planId={detail.id} onPlanChanged={() => invalidatePlanner(detail.id)} />

              <ContainerPlannerCustomerAllocation
                planId={detail.id}
                onPlanChanged={() => invalidatePlanner(detail.id)}
              />

              <ContainerPlannerShipments planId={detail.id} onPlanChanged={() => invalidatePlanner(detail.id)} />

              <ContainerPlannerOptimizer
                planId={detail.id}
                capacityBales={detail.capacityBales}
                includeGarbageWipers={detail.includeGarbageWipers}
                onPlanChanged={() => invalidatePlanner(detail.id)}
              />

              <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-6">
                {detail.containers.map((container) => (
                  <Card key={container.id} className={container.isLocked ? "border-amber-500/40" : undefined}>
                    <CardContent className="p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold">{container.name}</div>
                          <div className="mt-1 text-lg font-semibold tabular-nums">
                            {formatQty(container.totalBales)}
                            <span className="ml-1 text-xs font-normal text-muted-foreground">
                              / {formatQty(container.capacityBales)}
                            </span>
                          </div>
                        </div>
                        <Button
                          size="icon"
                          variant={container.isLocked ? "secondary" : "ghost"}
                          className="h-8 w-8 shrink-0"
                          disabled={lockMutation.isPending}
                          onClick={() =>
                            lockMutation.mutate({
                              planId: detail.id,
                              containerId: container.id,
                              isLocked: !container.isLocked,
                            })
                          }
                          title={container.isLocked ? "Unlock container" : "Lock container"}
                          data-testid={`button-container-lock-${container.id}`}
                        >
                          {container.isLocked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                        </Button>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full bg-foreground/50"
                          style={{
                            width: `${Math.min(
                              100,
                              container.capacityBales > 0 ? (container.totalBales / container.capacityBales) * 100 : 0
                            )}%`,
                          }}
                        />
                      </div>
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        {container.isLocked ? "Locked · rebalance protected" : "Unlocked"}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>

              {moveSource && (
                <ContainerPlannerSavedPlansSection1
                  moveSource={moveSource}
                  moveQty={moveQty}
                  setMoveQty={setMoveQty}
                  moveDestinationId={moveDestinationId}
                  setMoveDestinationId={setMoveDestinationId}
                  unlockedDestinations={unlockedDestinations}
                  moveMutation={moveMutation}
                  detail={detail}
                  setMoveSource={setMoveSource}
                />
              )}

              <ContainerPlannerSavedPlansSection3
                detail={detail}
                productRows={productRows}
                lineLookup={lineLookup}
                setMoveSource={setMoveSource}
                setMoveQty={setMoveQty}
              />

              <p className="text-[11px] text-muted-foreground">
                Clicking a quantity in an unlocked container opens the move control. Moving bales preserves the plan's
                product totals. Rebalance rewrites unlocked containers only; locked containers are never changed.
              </p>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
