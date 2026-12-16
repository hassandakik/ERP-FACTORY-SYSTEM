// Extracted from ./retailStockCount.ts
import { writeOrdinarySackStockTx } from "../ordinarySackStockTx";
import { and, eq, gte } from "drizzle-orm";
import { retailStockCountLines, retailStockMovements } from "@shared/schema";
import { addMovement, lockInventoryRow, setInventoryQuantity } from "../retailStockLedger";
import { trackRetailStockValueTx } from "../retailInventoryJournal";
import { finalizeRetailStockCountLine } from "./retailStockCountMath";
import { RetailStockCountConflictError, lockSessionRow } from "./startRetailStockCountSession";

type CountLine = typeof retailStockCountLines.$inferSelect;
type Session = Awaited<ReturnType<typeof lockSessionRow>>;
export type CountInput = {
  companyId: number;
  sessionId: number;
  userId: string;
  allowUncounted?: boolean;
  confirmVariance?: boolean;
  notes?: string | null;
};
export async function assertCountIsCurrent(
  tx: Parameters<typeof lockSessionRow>[0],
  companyId: number,
  session: Session,
  line: CountLine
) {
  // A post-count sale, transfer or return must never be undone by writing the
  // stale physical quantity. Stock writers take this same inventory row lock.
  if (!line.countedAt) {
    throw new RetailStockCountConflictError(
      "Count timestamp is missing. Recount this line before finalizing.",
      "STOCK_COUNT_RECOUNT_REQUIRED",
      { lineId: line.id }
    );
  }
  const [laterMovement] = await tx
    .select({ id: retailStockMovements.id })
    .from(retailStockMovements)
    .where(
      and(
        eq(retailStockMovements.companyId, companyId),
        eq(retailStockMovements.locationId, session.locationId),
        eq(retailStockMovements.variantId, line.variantId),
        gte(retailStockMovements.createdAt, line.countedAt)
      )
    )
    .limit(1);
  if (laterMovement) {
    throw new RetailStockCountConflictError(
      "Stock moved after this line was counted. Recount the line before finalizing.",
      "STOCK_COUNT_RECOUNT_REQUIRED",
      { lineId: line.id, variantId: line.variantId }
    );
  }
}

export async function applyCountMovement(
  tx: Parameters<typeof lockSessionRow>[0],
  input: CountInput,
  session: Session,
  line: CountLine,
  state: {
    stockValue: Awaited<ReturnType<typeof trackRetailStockValueTx>>;
    stock: Awaited<ReturnType<typeof lockInventoryRow>>;
    outcome: ReturnType<typeof finalizeRetailStockCountLine>;
    expectedQuantity: number;
    countedQuantity: number;
  }
) {
  const { stockValue, stock, outcome, expectedQuantity, countedQuantity } = state;
  const tracked = await writeOrdinarySackStockTx(tx, {
    companyId: input.companyId,
    variantId: line.variantId,
    locationId: session.locationId,
    actor: { userId: input.userId },
    tracker: stockValue,
    eventKey: "count:" + session.id + ":" + line.id,
    kind: "adjust",
    target: outcome.finalQuantity,
  });
  if (!tracked)
    await setInventoryQuantity(tx, input.companyId, line.variantId, session.locationId, outcome.finalQuantity);
  await addMovement(tx, {
    companyId: input.companyId,
    variantId: line.variantId,
    locationId: session.locationId,
    movementType: "stock_count",
    quantityDelta: outcome.movementDelta,
    before: stock.quantity,
    after: outcome.finalQuantity,
    eventKey: `stock_count:${session.id}:${line.id}`,
    referenceType: "retail_stock_count",
    referenceId: session.id,
    createdBy: input.userId,
    metadata: {
      ...(tracked ? { sackStock: tracked.allocation } : {}),
      stockCountSessionId: session.id,
      stockCountLineId: line.id,
      sessionCode: session.code,
      expectedQuantity,
      countedQuantity,
      liveQuantity: stock.quantity,
      varianceQuantity: outcome.varianceQuantity,
    },
  });
}
