// Extracted from ./ContainerPlannerSavedPlans.tsx
import { ArrowRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatCount as formatQty } from "@/lib/formatNumber";
import type { MoveSource } from "@/pages/factory/factorystockallocationv5/components/ContainerPlannerSavedPlansTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useContainerPlannerSavedPlansState } from "./useContainerPlannerSavedPlansState";
import type { UseMutationResult } from "@tanstack/react-query";
import type { PlanDetail } from "@/pages/factory/factorystockallocationv5/components/ContainerPlannerSavedPlansTypes";

export function ContainerPlannerSavedPlansSection1({
  moveSource,
  moveQty,
  setMoveQty,
  moveDestinationId,
  setMoveDestinationId,
  unlockedDestinations,
  moveMutation,
  detail,
  setMoveSource,
}: {
  moveSource: MoveSource;
  moveQty: string;
  setMoveQty: Dispatch<SetStateAction<string>>;
  moveDestinationId: string;
  setMoveDestinationId: Dispatch<SetStateAction<string>>;
  unlockedDestinations: ReturnType<typeof useContainerPlannerSavedPlansState>["unlockedDestinations"];
  moveMutation: UseMutationResult<
    { plan: PlanDetail },
    Error,
    { planId: number; source: MoveSource; destinationId: number; quantity: number },
    unknown
  >;
  detail: PlanDetail;
  setMoveSource: Dispatch<SetStateAction<MoveSource | null>>;
}) {
  return (
    <div className="rounded-lg border border-primary/30 bg-primary/5 p-3" data-testid="container-plan-move-panel">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">Move product</p>
          <p className="truncate text-sm font-semibold">
            {moveSource.productName} · {moveSource.containerName}
          </p>
          <p className="text-xs text-muted-foreground">Up to {formatQty(moveSource.maxQty)} bales available.</p>
        </div>
        <div className="w-full lg:w-28">
          <label className="mb-1 block text-xs text-muted-foreground">Quantity</label>
          <Input
            value={moveQty}
            onChange={(event) => setMoveQty(event.target.value)}
            inputMode="numeric"
            className="h-9"
            data-testid="input-container-plan-move-qty"
          />
        </div>
        <div className="w-full lg:w-56">
          <label className="mb-1 block text-xs text-muted-foreground">Destination</label>
          <Select
            value={moveDestinationId || "__none__"}
            onValueChange={(v) => setMoveDestinationId(v === "__none__" ? "" : v)}
          >
            <SelectTrigger
              className="h-9 w-full text-sm"
              data-testid="select-container-plan-move-destination"
              aria-label="Destination"
            >
              <SelectValue placeholder="Choose destination" />
            </SelectTrigger>
            <SelectContent>
              {unlockedDestinations.length === 0 ? (
                <SelectItem value="__none__">No unlocked destination has space</SelectItem>
              ) : (
                unlockedDestinations.map((container) => (
                  <SelectItem key={container.id} value={String(container.id)}>
                    {container.name} · {formatQty(container.capacityBales - container.totalBales)} free
                  </SelectItem>
                ))
              )}
            </SelectContent>
          </Select>
        </div>
        <Button
          size="sm"
          disabled={
            moveMutation.isPending ||
            !moveDestinationId ||
            !Number.isSafeInteger(Number(moveQty)) ||
            Number(moveQty) < 1 ||
            Number(moveQty) > moveSource.maxQty
          }
          onClick={() =>
            moveMutation.mutate({
              planId: detail.id,
              source: moveSource,
              destinationId: Number(moveDestinationId),
              quantity: Number(moveQty),
            })
          }
          data-testid="button-container-plan-move-submit"
        >
          {moveMutation.isPending ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <ArrowRight className="mr-2 h-4 w-4" />
          )}
          Move
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setMoveSource(null)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
