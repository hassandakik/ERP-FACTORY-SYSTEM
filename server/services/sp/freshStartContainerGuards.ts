import type { GoldenCoastPhase8RoleAccounts } from "../accounting/golden-coast-container-offload/goldenCoastContainerOffload";
import type { DbLike } from "./golden-coast-cutover-fifo/spGoldenCoastCutoverFifoHelpers";
import { GoldenCoastPhase8RouteError } from "./spGoldenCoastSupport";

export interface GoldenCoastPhase8FreshStartGuards {
  assertPhase8Ready(conn: DbLike, companyId: number): Promise<void>;
  resolveRoleAccounts(conn: DbLike, companyId: number): Promise<GoldenCoastPhase8RoleAccounts>;
  validateStockItems(conn: DbLike, companyId: number, ids: readonly number[]): Promise<void>;
}

export function assertContainerIsNew(fundingReplayed: boolean, sameNumberCount: number) {
  if (fundingReplayed) {
    throw new GoldenCoastPhase8RouteError(
      "Fresh Start funding replay exists without its container source document",
      "GC_PHASE8_IDEMPOTENCY_CORRUPT",
      409
    );
  }
  if (sameNumberCount > 0) {
    throw new GoldenCoastPhase8RouteError(
      "Container already imported into this company",
      "GC_PHASE8_DUPLICATE_CONTAINER",
      409
    );
  }
}
