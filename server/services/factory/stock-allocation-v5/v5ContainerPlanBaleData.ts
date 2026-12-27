import { factoryOperationalLocationPolicy } from "../operationalLocationPolicy";
import { operationalLocationAllowed } from "@shared/factoryOperationalLocation";
import { type AssignableBale, normalizeBaleToken } from "@shared/containerBaleAssignment";
import { toAssignableBale, type BaleLookupRow } from "./container-plan-bales-data";
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../../lib/validateRequest";
import {
  containerParams,
  baleTokens,
} from "../../../routes/factory/stock-allocation-v5/registerV5ContainerBaleRemovalRoutes";

export const assignBalesInput = {
  params: containerParams,
  query: emptyQuery,
  body: z.strictObject({ auto: z.boolean().optional(), ...baleTokens }),
} satisfies RequestSchemas;

export type RequestedBale = { token: string; bale: AssignableBale | null };
type OperationalLocationPolicy = Awaited<ReturnType<typeof factoryOperationalLocationPolicy>>;

/** Requested bales in token order: ids first, then scanned codes; unknown tokens carry a null bale. */
export function requestedFromLookup(rows: BaleLookupRow[], baleIds: number[], baleCodes: string[]): RequestedBale[] {
  const byId = new Map(rows.map((row) => [Number(row.id), row]));
  const byCode = new Map<string, BaleLookupRow>();
  for (const row of rows) {
    byCode.set(normalizeBaleToken(row.bale_code), row);
    byCode.set(normalizeBaleToken(row.reference_number), row);
  }
  return [
    ...baleIds.map((id) => {
      const row = byId.get(id);
      return { token: String(id), bale: row ? toAssignableBale(row) : null };
    }),
    ...baleCodes.map((code) => {
      const row = byCode.get(code);
      return { token: code, bale: row ? toAssignableBale(row) : null };
    }),
  ];
}

/** Re-reads each requested bale's status from the locked rows; missing, LOST or out-of-location bales become null. */
export function withLockedStatuses(
  requested: RequestedBale[],
  lockedRows: Array<{ id: number; status: string; erp_location_id: number | null }>,
  locationPolicy: OperationalLocationPolicy
): RequestedBale[] {
  const statusById = new Map(
    lockedRows
      .filter((row) => operationalLocationAllowed(locationPolicy, row.erp_location_id))
      .map((row) => [Number(row.id), row.status])
  );
  return requested.map((item) => {
    if (!item.bale) return item;
    const status = statusById.get(item.bale.id);
    return {
      ...item,
      bale:
        status === undefined || status === "LOST" ? null : { ...item.bale, status: status as typeof item.bale.status },
    };
  });
}
