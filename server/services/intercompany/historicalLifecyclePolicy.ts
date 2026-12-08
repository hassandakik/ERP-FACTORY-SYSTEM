type Policy = {
  id: number;
  sourceCompanyId: number;
  destinationCompanyId: number;
  baseCurrency: string;
  relationshipType: string;
  sourceReceivableAccountId: number | null;
  sourcePurchaseAccountId: number | null;
  sourceSalesAccountId: number | null;
  sourceCostAccountId: number | null;
  destinationGitAccountId: number | null;
  destinationSupplierId: number | null;
};

export function historicalPolicySnapshot(policy: Policy) {
  const snapshot = {
    id: policy.id,
    sourceCompanyId: policy.sourceCompanyId,
    destinationCompanyId: policy.destinationCompanyId,
    baseCurrency: policy.baseCurrency,
    relationshipType: policy.relationshipType,
    sourceReceivableAccountId: policy.sourceReceivableAccountId,
    sourcePurchaseAccountId: policy.sourcePurchaseAccountId,
    sourceSalesAccountId: policy.sourceSalesAccountId,
    sourceCostAccountId: policy.sourceCostAccountId,
    destinationGitAccountId: policy.destinationGitAccountId,
    destinationSupplierId: policy.destinationSupplierId,
  };
  const ledgerIds = [
    snapshot.sourceReceivableAccountId, snapshot.sourcePurchaseAccountId,
    snapshot.sourceSalesAccountId, snapshot.sourceCostAccountId,
    snapshot.destinationGitAccountId,
  ];
  const ids = [snapshot.id, snapshot.sourceCompanyId, snapshot.destinationCompanyId, snapshot.destinationSupplierId, ...ledgerIds];
  if (ids.some(id => id === null || !Number.isSafeInteger(id) || id <= 0) ||
      new Set(ledgerIds).size !== ledgerIds.length ||
      snapshot.sourceCompanyId === snapshot.destinationCompanyId ||
      snapshot.baseCurrency !== "USD" || snapshot.relationshipType !== "container_trade") {
    throw new Error("Historical trade accounting policy is incomplete or ambiguous");
  }
  return snapshot;
}

export function assertHistoricalPolicySnapshot(recorded: unknown, current: Policy) {
  if (!recorded || typeof recorded !== "object" || Array.isArray(recorded)) {
    throw new Error("Historical conversion accounting policy evidence missing");
  }
  const snapshot = historicalPolicySnapshot(current);
  const evidence = recorded as Record<string, unknown>;
  for (const [key, value] of Object.entries(snapshot)) {
    if (evidence[key] !== value) throw new Error("Historical conversion accounting policy changed: " + key);
  }
}

/** Full group mode includes external suppliers with no current OTW PO. */
export function selectHistoricalGroupScope(input: {
  fullGroup: boolean;
  selectedContainerIds: readonly number[];
  requiredContainerIds: readonly number[];
  selectedPoSupplierIds: readonly number[];
  requiredSupplierIds: readonly number[];
  readySupplierIds: readonly number[];
}) {
  const sorted = (ids: readonly number[]) => [...new Set(ids)].sort((a,b)=>a-b);
  const selected = sorted(input.selectedContainerIds);
  const required = sorted(input.requiredContainerIds);
  if (input.fullGroup && (selected.length !== required.length || selected.some((id,i)=>id!==required[i]))) {
    throw new Error("Full group rehearsal requires every outstanding eligible container, with no omissions or additions");
  }
  const supplierIds = sorted(input.fullGroup ? input.requiredSupplierIds : input.selectedPoSupplierIds);
  const ready = new Set(input.readySupplierIds);
  if (supplierIds.some(id=>!ready.has(id))) {
    throw new Error("Full supplier scope includes held or unreviewed supplier mappings");
  }
  return supplierIds;
}
