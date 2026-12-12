/** Pure scope rules for read-only financial reports and immutable revision evidence. */
export function canReadWholeCompanyReport(assignedLocationId: number | null, isPos: boolean): boolean {
  return !isPos && assignedLocationId === null;
}

export function restrictReportLocation(
  assignedLocationId: number | null,
  requested: unknown,
): { allowed: true; locationId: string | undefined } | { allowed: false } {
  if (requested !== undefined && (typeof requested !== "string" || !/^-?\d+$/.test(requested))) return { allowed: false };
  if (typeof requested === "string" && (!Number.isSafeInteger(Number(requested)) || (Number(requested) <= 0 && requested !== "-1")))
    return { allowed: false };
  if (assignedLocationId === null) return { allowed: true, locationId: requested as string | undefined };
  if (requested !== undefined && Number(requested) !== assignedLocationId) return { allowed: false };
  return { allowed: true, locationId: String(assignedLocationId) };
}

export function reportFinancialFieldsAllowed(
  featureAccess: boolean,
  hidden: readonly string[],
  restrictedFields: readonly string[],
): boolean {
  return featureAccess && !restrictedFields.some((field) => hidden.includes(field));
}

type RevisionEvidence = {
  destinationLocationId: number;
  sourceLocationId: number | null;
  items: readonly { sourceLocationId: number | null }[];
};

/** Receiving locations may see all incoming evidence. A source location may
 * receive the complete revision only when every recorded source leg is visible.
 * Never slice immutable approval evidence into a different document. */
export function canReadCompleteRevision(revision: RevisionEvidence, allowed: ReadonlySet<number>): boolean {
  if (allowed.has(revision.destinationLocationId)) return true;
  if (revision.items.length === 0)
    return revision.sourceLocationId !== null && allowed.has(revision.sourceLocationId);
  return revision.items.every((item) => {
    const source = item.sourceLocationId ?? revision.sourceLocationId;
    return source !== null && allowed.has(source);
  });
}
