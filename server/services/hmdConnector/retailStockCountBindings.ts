import type { RemainingBinding } from "../../../../hmd-system-connector/src/remaining/index.mjs";
import { loadRetailStockCountSession } from "../retail/retail-stock-count/retailStockCount";
import { authorizeRetailStockCountRead } from "./retailStockCountAuthorization";
import { quantity, stable } from "./posDraftValues";

type Actor = { employeeId: string };
type StockCountRequest = { sessionId: number; locationId: number };

async function output(
  context: unknown,
  actor: Actor,
  companyId: number,
  request: StockCountRequest
) {
  if (!(await authorizeRetailStockCountRead(context, actor, companyId, request.locationId))) {
    throw new Error("HMD Retail stock-count access revoked");
  }
  const session = await loadRetailStockCountSession(companyId, request.sessionId);
  if (!session || session.locationId !== request.locationId) {
    throw new Error("HMD Retail stock-count session unavailable");
  }
  if (!(["review", "finalized"] as const).includes(session.status as "review" | "finalized")) {
    throw new Error("HMD Retail stock-count session is not complete for review or finalized");
  }
  if (session.lines.length === 0 || session.lines.length > 100) {
    throw new Error("HMD Retail stock-count session is outside the bounded line limit");
  }
  if (session.lines.some((line) => line.countedQuantity === null)) {
    throw new Error("HMD Retail stock-count session contains incomplete lines");
  }
  const lines = session.lines.map((line) => ({
    lineId: line.id,
    variantId: line.variantId,
    expectedQuantity: quantity(String(line.expectedQuantity)),
    countedQuantity: quantity(String(line.countedQuantity)),
  }));
  const state = {
    companyId,
    sessionId: session.id,
    locationId: session.locationId,
    status: session.status as "review" | "finalized",
    lines,
  };
  return { ...state, revision: stable(state) };
}

export function createHmdRetailStockCountBindings(input: {
  erpCommit: string;
}): readonly RemainingBinding<unknown>[] {
  if (!/^[a-f0-9]{40}$/.test(input.erpCommit)) throw new Error("Invalid HMD ERP revision");
  return [
    Object.freeze({
      key: "stock_count" as const,
      reviewId: `erp-retail-stock-count-read-${input.erpCommit.slice(0, 12)}`,
      authorize: (
        context: unknown,
        actor: Actor,
        companyId: number,
        request: StockCountRequest
      ) => authorizeRetailStockCountRead(context, actor, companyId, request.locationId),
      read: output,
    }),
  ];
}
