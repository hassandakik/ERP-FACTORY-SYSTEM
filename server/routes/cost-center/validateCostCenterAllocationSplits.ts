// Extracted from ./costCenterRoutes.ts
import { toMoney, sumMoney } from "../../lib/money";
import { ApiError, sourceInCompany, sourceTreatment } from "../../services/cost-center/costCenterSources";
import type { PoolClient } from "pg";
import { lockCompanyWithClient } from "../../lib/companyLocks";

export async function validateCostCenterAllocationSplits(
  client: PoolClient,
  actor: { companyId: number; userId: string; username: string },
  kind: "voucher_entry" | "factory_daybook",
  sourceId: number,
  input: {
    splits: {
      costCenterId: number;
      amountNative: string;
      amountBase: string;
      costTreatment: "EXPENSE" | "INVENTORY_COST" | "OTHER";
    }[];
    reason: string;
  }
) {
  // Matches the DB trigger advisory key, blocking interleaved replacements.
  await lockCompanyWithClient(client, "costCenterAllocations", actor.companyId);
  const source = await sourceInCompany(client, actor.companyId, kind, sourceId);
  const treatment = sourceTreatment(source, kind);
  if (input.splits.some((s) => s.costTreatment !== treatment)) {
    throw new ApiError(409, "Expense vs inventory classification must match the posted source");
  }
  const native = sumMoney(input.splits.map((s) => s.amountNative));
  const base = sumMoney(input.splits.map((s) => s.amountBase));
  const totalNative = toMoney(source.amountNative);
  const totalBase = toMoney(source.amountBase);
  if (native.gt(totalNative) || base.gt(totalBase)) throw new ApiError(409, "Split exceeds source amount");
  // Require proportional historical currency valuation, except for
  // permitted 6dp rounding. Prevent arbitrary client-submitted USD values.
  if (totalNative.lte(0) || totalBase.lt(0)) throw new ApiError(409, "Source has no allocatable amount");
  const tolerance = toMoney("0.000001").times(input.splits.length + 1);
  for (const s of input.splits) {
    const expected = toMoney(s.amountNative).times(totalBase).dividedBy(totalNative);
    if (toMoney(s.amountBase).minus(expected).abs().gt(tolerance)) {
      throw new ApiError(409, "Historical USD allocation does not match source proportion");
    }
  }
  const ids = input.splits.map((s) => s.costCenterId);
  if (ids.length) {
    const selected = await client.query(
      "SELECT id FROM cost_centers WHERE company_id=$1 AND active=true AND id=ANY($2::int[]) FOR SHARE",
      [actor.companyId, ids]
    );
    if (selected.rows.length !== ids.length) throw new ApiError(409, "A split uses a missing or archived cost center");
  }
  return { source, native, base, totalNative, totalBase };
}
