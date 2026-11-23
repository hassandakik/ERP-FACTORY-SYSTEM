// Extracted from ./costCenterRoutes.ts
import { audit, splitList } from "./costCenterRoutesSourceInCompany";
import type { PoolClient } from "pg";
import type { registerCostCenterPrefixPart2Step2 } from "./registerCostCenterPrefixPart2Step2";
import type { registerCostCenterPrefixPart2Step1 } from "./registerCostCenterPrefixPart2Step1";

export async function registerCostCenterPrefixPart2Step3(
  {
    before,
    native,
    base,
    totalNative,
    totalBase,
  }: Pick<Awaited<ReturnType<typeof registerCostCenterPrefixPart2Step2>>, "before"> &
    Pick<
      Awaited<ReturnType<typeof registerCostCenterPrefixPart2Step1>>,
      "native" | "base" | "totalNative" | "totalBase"
    >,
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
  const after = await splitList(client, actor.companyId, kind, sourceId);
  await audit(
    client,
    actor,
    after.length === 0 ? "delete" : before.length ? "update" : "create",
    "cost_center_allocations",
    null,
    kind + ":" + sourceId,
    { splits: before, reason: input.reason },
    { splits: after, reason: input.reason }
  );
  return {
    sourceType: kind,
    sourceId,
    splits: after,
    allocatedNative: native.toFixed(6),
    allocatedBase: base.toFixed(6),
    unallocatedNative: totalNative.minus(native).toFixed(6),
    unallocatedBase: totalBase.minus(base).toFixed(6),
  };
}
