import type { ReferenceLookupResult } from "./types";

/** The reference of the bale on screen. A bale found by its own reference may have no printed label. */
export function lookupReferenceNumber(result: ReferenceLookupResult | null): string | undefined {
  return result?.labelPrint?.referenceNumber || result?.baleInfo?.referenceNumber;
}
