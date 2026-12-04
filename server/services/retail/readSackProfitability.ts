import { z } from "zod";
import { db } from "../../db";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { readProfitSnapshot } from "./sackProfitabilitySnapshot";
import { projectSackProfitability } from "./sackProfitabilityProjection";
import {
  SackProfitEvidenceError,
  sackProfitabilityQuerySchema,
} from "./sackProfitabilityFilters";
export {
  SackProfitEvidenceError,
  sackProfitabilityQuerySchema,
} from "./sackProfitabilityFilters";
type Snapshot = Awaited<ReturnType<typeof readProfitSnapshot>>;
export async function readSackProfitability(
  companyId: number,
  raw: unknown,
  options: { exportAll?: boolean } = {},
) {
  const filters = sackProfitabilityQuerySchema.parse(raw);
  if (filters.companyId !== undefined && filters.companyId !== companyId)
    throw Error("Active company changed; reopen the report");
  return db.transaction(
    async (tx) => {
      await assertTransactionCompanyScope(tx, companyId);
      let snapshot: Snapshot;
      try {
        snapshot = await readProfitSnapshot(tx, companyId, filters);
      } catch (error) {
        if (error instanceof z.ZodError)
          throw new SackProfitEvidenceError(
            "Original POS or movement evidence is incomplete",
          );
        throw error;
      }
      try {
        return projectSackProfitability(
          snapshot,
          filters,
          options.exportAll === true,
        );
      } catch (error) {
        if (error instanceof SackProfitEvidenceError) throw error;
        throw new SackProfitEvidenceError(
          "Original sack items, movement history or booked costs do not reconcile",
        );
      }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
