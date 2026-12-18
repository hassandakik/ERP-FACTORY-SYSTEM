// The colour and queue position a Priority Scan save resolves to.
import { defined } from "@shared/defined";

type PriorityColor = { color: string; colorKey: string };
type ExistingPriorityConfig = PriorityColor & { priority: number; enabled: boolean };

/** A move keeps the loading's current colour; otherwise the validated requested colour applies. */
export function priorityScanColor(
  moveOnly: boolean,
  existing: ExistingPriorityConfig | undefined,
  requestedColor: PriorityColor | null
): PriorityColor {
  return moveOnly && existing
    ? { color: existing.color, colorKey: existing.colorKey }
    : defined(requestedColor, "validated priority color");
}

/**
 * A manager's requested position wins; otherwise an active loading keeps its
 * place and a newly enabled one joins the end of the remaining queue.
 */
export function effectivePriorityScanPosition(input: {
  canManagePriority: boolean;
  requestedPriority: number | null;
  existing: ExistingPriorityConfig | undefined;
  remainingActiveCount: number;
}): number {
  const { canManagePriority, requestedPriority, existing, remainingActiveCount } = input;
  return canManagePriority && requestedPriority !== null
    ? requestedPriority
    : existing?.enabled
      ? existing.priority
      : remainingActiveCount + 1;
}
