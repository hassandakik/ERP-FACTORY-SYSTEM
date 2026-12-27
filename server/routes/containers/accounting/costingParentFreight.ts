import { defined } from "@shared/defined";
import type { IntercoFreightOpts } from "../../../services/containers/resolveIntercoParentVoucher";
import type { poFreightContext } from "./costingHelpers";

type PoFreightContext = ReturnType<typeof poFreightContext>;

/** Freight the parent paid for a subsidiary PO, carried on its INTERCO-PARENT voucher; none otherwise. */
export function parentFreightOptions(
  freight: Pick<PoFreightContext, "hasParentFreight" | "poFreight" | "poFreightParentAccountId">,
  subsidiaryCompanyId: number
): IntercoFreightOpts | undefined {
  return freight.hasParentFreight
    ? {
        freightAmount: freight.poFreight,
        freightParentAccountId: defined(freight.poFreightParentAccountId, "parent freight account"),
        subsidiaryCompanyId,
      }
    : undefined;
}
