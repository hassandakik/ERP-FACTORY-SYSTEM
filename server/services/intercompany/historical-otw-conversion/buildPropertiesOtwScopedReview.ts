import { auditDigest } from "../cutoverAuditJson";
import type { CutoverBaseline } from "../payment-core/supplierTransferPlan";

type BaselineData = CutoverBaseline["data"];
type Policy = BaselineData["documents"]["policies"][number];
type LedgerControl = BaselineData["controls"][number]["ledger"][number];

/**
 * The baseline evidence the scoped review reads. Sections it only digests
 * whole are `unknown`; the digest covers whatever they hold.
 */
export interface PropertiesOtwScopedReviewSource {
  schemaVersion: BaselineData["schemaVersion"];
  propertiesCompanyId: BaselineData["propertiesCompanyId"];
  erpCompanyId: BaselineData["erpCompanyId"];
  asOf: BaselineData["asOf"];
  topology: unknown;
  analysis: unknown;
  documents: {
    supplierMasters: ReadonlyArray<Pick<BaselineData["documents"]["supplierMasters"][number], "id">>;
    creditAccountIds: BaselineData["documents"]["creditAccountIds"];
    policies: ReadonlyArray<
      Partial<
        Pick<
          Policy,
          | "sourceReceivableAccountId"
          | "sourcePurchaseAccountId"
          | "sourceSalesAccountId"
          | "sourceCostAccountId"
          | "sourceChargeAccrualAccountId"
          | "destinationPayableAccountId"
          | "destinationGitAccountId"
        >
      >
    >;
  };
  phase2Review: {
    supplierReview: unknown;
    parentReview: unknown;
    creditReview: ReadonlyArray<
      Pick<
        BaselineData["phase2Review"]["creditReview"][number],
        "childCreditAccountId" | "originalParentReceivableAccountId"
      >
    >;
  };
  controls: ReadonlyArray<{
    companyId: BaselineData["controls"][number]["companyId"];
    ledger: ReadonlyArray<Pick<LedgerControl, "id" | "kind">>;
    closedPeriods: unknown;
  }>;
}

/**
 * Read-only companion to the full baseline. The document collector already
 * covers supplier/credit journals, PO provenance, charges, stock identities and
 * linked receipts. Keep that complete evidence; exclude only unrelated ambient
 * inventory/ledger activity. This digest is not accepted for posting.
 */
export function buildPropertiesOtwScopedReview(data: PropertiesOtwScopedReviewSource) {
  const { documents, phase2Review } = data;
  const suppliers = new Set(documents.supplierMasters.map((row) => row.id));
  const accounts = new Set(documents.creditAccountIds);
  for (const row of phase2Review.creditReview) {
    if (row.childCreditAccountId !== null) accounts.add(row.childCreditAccountId);
    if (row.originalParentReceivableAccountId !== null) accounts.add(row.originalParentReceivableAccountId);
  }
  for (const policy of documents.policies) {
    for (const id of [
      policy.sourceReceivableAccountId,
      policy.sourcePurchaseAccountId,
      policy.sourceSalesAccountId,
      policy.sourceCostAccountId,
      policy.sourceChargeAccrualAccountId,
      policy.destinationPayableAccountId,
      policy.destinationGitAccountId,
    ]) {
      if (id != null) accounts.add(id);
    }
  }
  const relevantBalancesAndPeriods = data.controls.map(({ companyId, ledger, closedPeriods }) => ({
    companyId,
    ledger: ledger.filter(
      ({ id, kind }) =>
        id !== null && ((kind === "supplier" && suppliers.has(id)) || (kind === "ledger" && accounts.has(id)))
    ),
    closedPeriods,
  }));
  const sections = {
    topology: auditDigest({
      propertiesCompanyId: data.propertiesCompanyId,
      erpCompanyId: data.erpCompanyId,
      topology: data.topology,
      asOf: data.asOf,
    }),
    documents: auditDigest(documents),
    review: auditDigest({
      supplierReview: phase2Review.supplierReview,
      parentReview: phase2Review.parentReview,
      creditReview: phase2Review.creditReview,
      analysis: data.analysis,
    }),
    balancesAndPeriods: auditDigest(relevantBalancesAndPeriods),
  };
  const version = "properties-otw-scoped-review-v1" as const;
  return {
    version,
    digest: auditDigest({ version, baselineSchema: data.schemaVersion, sections }),
    sections,
    postingAuthorized: false as const,
    productionActivationAuthorized: false as const,
  };
}
