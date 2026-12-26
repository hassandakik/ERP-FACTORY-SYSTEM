import { useState } from "react";

const NONE: string[] = [];

/**
 * The stock groups of the selected companies. Every choice in the picker loads a
 * new report, so the last list stays up while it loads: otherwise the picker
 * empties after the first tick. Another company selection starts without a list.
 */
export function useKnownStockGroups(loaded: string[] | undefined, companyIds: number[]): string[] {
  const companies = companyIds.join(",");
  const [known, setKnown] = useState({ companies, groups: NONE });
  if (loaded && (known.groups !== loaded || known.companies !== companies)) setKnown({ companies, groups: loaded });
  return loaded ?? (known.companies === companies ? known.groups : NONE);
}
