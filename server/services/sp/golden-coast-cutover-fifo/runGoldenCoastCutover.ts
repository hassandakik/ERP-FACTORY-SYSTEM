import { db } from "../../../db";
import { sql } from "drizzle-orm";
import { isGoldenCoastCompany } from "./spGoldenCoastCutoverFifoHelpers";
import { GoldenCoastPhase4CutoverError } from "../../accounting/golden-coast/goldenCoastCutoverFifo";
import { loadSnapshotState } from "./goldenCoastCutoverSnapshot";
import { spStockMovements } from "@shared/schema";

export function runGoldenCoastCutover(companyId: number) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`golden-coast-phase4-cutover:${companyId}`}))`);
    if (!(await isGoldenCoastCompany(tx, companyId))) {
      throw new GoldenCoastPhase4CutoverError("Golden Coast account setup is not configured");
    }
    const state = await loadSnapshotState(tx, companyId);
    if (state.posted) return { ...state, replayed: true };
    if (!state.canPost || !state.plan) {
      throw new GoldenCoastPhase4CutoverError(state.blockers.join(" ") || "Cutover FIFO is not ready");
    }
    const inserted = [];
    for (const movement of state.plan.movements) {
      const [row] = await tx.insert(spStockMovements).values(movement).returning();
      inserted.push(row);
    }
    return { ...(await loadSnapshotState(tx, companyId)), inserted, replayed: false };
  });
}
