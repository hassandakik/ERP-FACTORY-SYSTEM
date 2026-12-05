import { useEffect, useMemo } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { resolveFactoryOperationalLocations } from "@shared/factoryOperationalLocation";

type LocationOption = { id: number; name: string; active?: boolean | null; deletedAt?: unknown; companyId?: number | null };
const EMPTY_LOCATIONS: never[] = [];

/** Used by operational pickers only. Inventory and stock transfers keep
 * their own unfiltered location lists. The server enforces the same policy. */
export function useFactoryOperationalLocations<T extends LocationOption>(
  locations: readonly T[] | undefined,
  selectedLocationId: string,
  setSelectedLocationId: (id: string) => void,
  enabled = true,
) {
  const { selectedCompany } = useCompany();
  const source = locations ?? EMPTY_LOCATIONS;
  const policy = useMemo(() => resolveFactoryOperationalLocations(selectedCompany, source), [selectedCompany, source]);
  useEffect(() => {
    if (!enabled || !locations) return;
    if (policy.restricted) {
      const expected = policy.defaultLocationId === null ? "" : String(policy.defaultLocationId);
      if (selectedLocationId !== expected) setSelectedLocationId(expected);
    } else if (!selectedLocationId && policy.defaultLocationId !== null) {
      setSelectedLocationId(String(policy.defaultLocationId));
    }
  }, [enabled, locations, policy, selectedLocationId, setSelectedLocationId]);
  return policy;
}
