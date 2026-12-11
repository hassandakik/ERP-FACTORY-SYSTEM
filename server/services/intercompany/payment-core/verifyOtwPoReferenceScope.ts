export const productionOtwPoReferenceCounts = { total: 577, transferred: 122, archived: 444, retained: 11 } as const;

type OriginalPoReference = { id: number; companyId: number; containerId: number | null };
type Scope = {
  original: readonly OriginalPoReference[];
  enrolledCompanyIds: readonly number[];
  retainedCompanyIds: readonly number[];
  selectedContainerIds: readonly number[];
  convertedPoIds: readonly number[];
  archivedPoIds: readonly number[];
};

export function verifyOtwPoReferenceScope(scope: Scope) {
  const enrolled = new Set(scope.enrolledCompanyIds);
  const retained = new Set(scope.retainedCompanyIds);
  const selected = new Set(scope.selectedContainerIds);
  if (selected.size !== scope.selectedContainerIds.length || [...retained].some((id) => enrolled.has(id))) {
    throw new Error("Original PO review has duplicate containers or overlapping companies");
  }

  const reviewed = scope.original.filter((p) => enrolled.has(p.companyId) || retained.has(p.companyId));
  if (new Set(reviewed.map((p) => p.id)).size !== reviewed.length) {
    throw new Error("Original PO review has duplicate references");
  }

  const transferred = reviewed.filter((p) => p.containerId !== null && selected.has(p.containerId));
  if (
    transferred.some((p) => !enrolled.has(p.companyId)) ||
    transferred.length !== selected.size ||
    new Set(transferred.map((p) => p.containerId)).size !== selected.size
  ) {
    throw new Error("Selected containers must each match one original enrolled PO");
  }

  const converted = new Set(transferred.map((p) => p.id));
  const archived = reviewed.filter((p) => enrolled.has(p.companyId) && !converted.has(p.id));
  const retainedPos = reviewed.filter((p) => retained.has(p.companyId));
  const exactIds = (actual: readonly number[], expected: readonly OriginalPoReference[]) => {
    const ids = new Set(actual);
    return actual.length === expected.length && ids.size === actual.length && expected.every((p) => ids.has(p.id));
  };
  if (!exactIds(scope.convertedPoIds, transferred) || !exactIds(scope.archivedPoIds, archived)) {
    throw new Error("Converted or archived PO identities differ from the original review");
  }
  return {
    total: reviewed.length,
    transferred: transferred.length,
    archived: archived.length,
    retained: retainedPos.length,
  };
}

export function compareProductionOtwPoReferenceCounts(actual: ReturnType<typeof verifyOtwPoReferenceScope>) {
  return (Object.keys(productionOtwPoReferenceCounts) as Array<keyof typeof productionOtwPoReferenceCounts>)
    .filter((key) => actual[key] !== productionOtwPoReferenceCounts[key])
    .map(
      (key) => `original PO references (${key}) expected ${productionOtwPoReferenceCounts[key]}, actual ${actual[key]}`
    );
}
