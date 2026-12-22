import { supplierCents, supplierMoney } from "../../intercompany/supplierTransferReconciliation";

export type CutoverOtwRow = {
  tradeId: number;
  containerId: number;
  sourceCompanyId: number;
  destinationCompanyId: number;
  state: string;
  originKind: string | null;
  batchState: string | null;
  cutoverDate: string;
  receiptDate: string | null;
  cancelDate: string | null;
  originalCompanyId: number | null;
  originalImportDate: string | null;
  originalCost: string | null;
  periodicMode: string | null;
  capitalizationMode: string | null;
  revisionDelta: string;
};

function validateLifecycle(r: CutoverOtwRow, companyId: number, seen: Set<number>) {
  if (
    seen.has(r.tradeId) ||
    r.sourceCompanyId === r.destinationCompanyId ||
    (companyId !== r.sourceCompanyId && companyId !== r.destinationCompanyId) ||
    r.batchState !== "confirmed" ||
    !["active", "canceled"].includes(r.state) ||
    (r.state === "canceled") !== (r.cancelDate !== null) ||
    (r.cancelDate !== null && r.receiptDate !== null)
  )
    throw new Error("Enrolled OTW lifecycle evidence is incomplete or ambiguous");
  seen.add(r.tradeId);
}

function historicalManifest(r: CutoverOtwRow) {
  if (
    r.originKind !== "historical-po" ||
    r.originalCompanyId !== r.destinationCompanyId ||
    !r.originalImportDate ||
    !r.originalCost ||
    r.originalImportDate > r.cutoverDate
  )
    throw new Error("Original historical OTW manifest is missing or inconsistent");
  return { imported: r.originalImportDate, cost: r.originalCost };
}

function historicalBasis(r: CutoverOtwRow, cost: string) {
  const periodic = ["legacy-periodic", "legacy-subsidiary-periodic"].includes(r.periodicMode ?? "");
  const git = ["direct-git", "purchase-and-git"].includes(r.capitalizationMode ?? "");
  if (periodic === git) throw new Error("Historical OTW accounting basis is ambiguous");
  const original = supplierCents(cost);
  if (original <= 0n) throw new Error("Invalid historical OTW cost");
  return { periodic, original };
}

/** The physical container remains in Properties for tracking, not for counting
 * goods twice. Historical periodic destination purchases still need computed
 * OTW; normal and GIT-capitalized linked purchases are carried by the ledger. */
export function projectCutoverOtw(companyId: number, asOf: string, rows: readonly CutoverOtwRow[]) {
  const excludedPhysicalIds = new Set<number>(),
    seen = new Set<number>();
  let additional = 0n;
  for (const r of rows) {
    validateLifecycle(r, companyId, seen);
    const canceled = r.cancelDate !== null && r.cancelDate <= asOf;
    const received = r.receiptDate !== null && r.receiptDate <= asOf;
    if (r.originKind === "excel") {
      if (companyId === r.sourceCompanyId && !canceled) excludedPhysicalIds.add(r.containerId);
      continue; // destination GIT is already in its ledger
    }
    const { imported, cost } = historicalManifest(r);
    const { periodic, original } = historicalBasis(r, cost);
    if (companyId === r.sourceCompanyId) {
      if (asOf < r.cutoverDate || !canceled) excludedPhysicalIds.add(r.containerId);
      continue;
    }
    if (!periodic || imported > asOf) continue;
    if (asOf < r.cutoverDate) {
      additional += original;
      continue;
    }
    if (!received && !canceled) {
      const adjusted = original + supplierCents(r.revisionDelta);
      if (adjusted <= 0n) throw new Error("Invalid revised OTW cost");
      additional += adjusted;
    }
  }
  return {
    excludedPhysicalIds: [...excludedPhysicalIds].sort((a, b) => a - b),
    additionalUsd: supplierMoney(additional),
  };
}
