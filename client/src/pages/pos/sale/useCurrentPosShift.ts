// The cashier's open shift, read for the Save / Update check.
import { useQuery } from "@tanstack/react-query";
import { API } from "@/lib/api/endpoints";
import { visibleTabInterval } from "@/lib/queryPolicies";
import { fetchCurrentPosShift } from "@/lib/api/posSaleReads";
import type { PosShift } from "../pos-components/posTypes";
import type { PosSaleSession } from "./usePosSaleSession";

/** The cashier's open shift at the active location (POS users only). */
export function useCurrentPosShift(
  posUser: PosSaleSession["posUser"],
  activeLocation: PosSaleSession["locations"]["active"]
) {
  return useQuery<PosShift | null>({
    queryKey: posUser && activeLocation ? [API.pos.currentShift.path, { locationId: activeLocation.id }] : [],
    queryFn: async () => (activeLocation ? fetchCurrentPosShift<PosShift>(activeLocation.id) : null),
    enabled: !!posUser && !!activeLocation,
    refetchInterval: visibleTabInterval(60_000),
  });
}
