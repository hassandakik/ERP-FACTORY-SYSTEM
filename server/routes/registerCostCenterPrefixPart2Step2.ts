// Extracted from ./costCenterRoutes.ts
import { splitList } from "./costCenterRoutesSourceInCompany";
import type { PoolClient } from "pg";

export async function registerCostCenterPrefixPart2Step2(
  client: PoolClient,
  actor: { companyId: number; userId: string; username: string },
  kind: "voucher_entry" | "factory_daybook",
  sourceId: number
) {
  const before = await splitList(client, actor.companyId, kind, sourceId);
  return { before };
}
