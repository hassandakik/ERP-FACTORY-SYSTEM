import { useEffect, useState } from "react";

/**
 * The company's stock groups, kept while the report reloads. Each tick changes
 * the report's query, and an empty list meanwhile would hide the other groups.
 */
export function useKnownStockGroups(loaded: string[] | undefined, companyId: number | undefined): string[] {
  const [known, setKnown] = useState<{ companyId: number | undefined; groups: string[] }>({ companyId, groups: [] });
  useEffect(() => {
    if (loaded) setKnown({ companyId, groups: loaded });
  }, [loaded, companyId]);
  return loaded ?? (known.companyId === companyId ? known.groups : []);
}
