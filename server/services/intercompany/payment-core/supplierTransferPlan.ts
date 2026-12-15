import {
  auditDigest,
  exactAmount,
  validCutoverDate,
  validateSupplierMappings,
  type SupplierMapping,
} from "./cutoverAuditCore";
import { projectSupplierTransferBridge } from "../supplierTransferReconciliation";
import type { capturePropertiesCutoverBaseline } from "../capture-cutover-baseline/capturePropertiesCutoverBaseline";
import { defined } from "@shared/defined";

export type CutoverBaseline = Awaited<ReturnType<typeof capturePropertiesCutoverBaseline>>;
export type TransferLine = { supplier: "source" | "target" | null; clearing: boolean; debit: string; credit: string };
export type SupplierTransferRequest = {
  baselineDigest: string;
  mappings: SupplierMapping[];
  postingDate: string;
  reason: string;
};

function line(supplier: TransferLine["supplier"], signed: string): TransferLine {
  const amount = exactAmount(signed);
  return {
    supplier,
    clearing: supplier === null,
    debit: amount.gt(0) ? amount.toFixed(2) : "0.00",
    credit: amount.lt(0) ? amount.abs().toFixed(2) : "0.00",
  };
}

/** Debit-positive supplier balance. Reverse on the original books, establish on the target. */
export function supplierTransferLegs(balance: string) {
  const amount = exactAmount(balance);
  if (!amount.eq(amount.toDecimalPlaces(2))) throw new Error("Supplier balance has unresolved sub-cent precision");
  if (amount.isZero()) return { source: [] as TransferLine[], target: [] as TransferLine[] };
  return {
    source: [line("source", amount.negated().toFixed(2)), line(null, amount.toFixed(2))],
    target: [line("target", amount.toFixed(2)), line(null, amount.negated().toFixed(2))],
  };
}

type Identity = { id: number; companyId: number };
type CompanyBalance = {
  companyId: number;
  canonical: string;
  recomputed: string;
  byCurrency: Array<{ currency: string; debit: string; credit: string }>;
};
type SafetyInput = {
  source: Identity;
  target: Identity | null;
  sourceBalances: CompanyBalance[];
  targetBalances: CompanyBalance[];
  postingDate: string;
  sourceCurrency: string | null;
  targetCurrency: string | null;
  sourceOpeningCurrency: string | null;
  targetOpeningCurrency: string | null;
  issues: string[];
  futureOrOptional: boolean;
  duplicates: boolean;
  closed: boolean;
  previouslyTransferred: boolean;
  ledgerBasisMismatch: boolean;
};

export function supplierTransferHoldReasons(input: SafetyInput): string[] {
  const reasons = [...input.issues];
  if (input.previouslyTransferred) reasons.push("already-transferred");
  if (input.duplicates) reasons.push("duplicate-evidence-review");
  if (input.futureOrOptional) reasons.push("future-or-optional-voucher");
  if (input.closed) reasons.push("closed-posting-period");
  if (input.ledgerBasisMismatch) reasons.push("ledger-basis-mismatch");
  if (
    [input.sourceCurrency, input.targetCurrency, input.sourceOpeningCurrency, input.targetOpeningCurrency].some(
      (c) => c !== null && c.toUpperCase() !== "USD"
    )
  )
    reasons.push("non-usd-opening-or-company");
  if (input.sourceBalances.some((r) => r.companyId !== input.source.companyId && !exactAmount(r.canonical).isZero()))
    reasons.push("foreign-posting-company-balance");
  const target = input.target;
  if (
    target &&
    input.targetBalances.some((r) => r.companyId !== target.companyId && !exactAmount(r.canonical).isZero())
  )
    reasons.push("target-foreign-posting-company-balance");
  for (const row of [...input.sourceBalances, ...input.targetBalances]) {
    if (row.recomputed !== row.canonical) reasons.push("unreconciled-supplier");
    if (
      row.byCurrency.some(
        (c) => c.currency.toUpperCase() !== "USD" && !exactAmount(c.debit).minus(exactAmount(c.credit)).isZero()
      )
    )
      reasons.push("native-currency-exposure");
  }
  return [...new Set(reasons)].sort();
}

type Data = CutoverBaseline["data"];
type SupplierMaster = Data["documents"]["supplierMasters"][number];
type SupplierBalanceRow = Data["analysis"]["supplierRows"][number];
type MappingResult = ReturnType<typeof validateSupplierMappings>["mappings"][number];
type SupplierRowContext = {
  data: Data;
  request: SupplierTransferRequest;
  transferredIds: readonly number[];
  target: SupplierMaster[];
  ambiguousMergeIds: Set<number>;
  byId: Map<number, SupplierBalanceRow>;
  master: Map<number, SupplierMaster>;
  voucherById: Map<number, Data["documents"]["voucherRows"][number]>;
  duplicateIds: Set<number>;
  closed: boolean;
};

function ambiguousMergeSupplierIds(
  mappings: readonly MappingResult[],
  source: SupplierMaster[],
  target: SupplierMaster[]
) {
  const realTax = (v: string | null) =>
    (v ?? "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
  const ambiguousMergeIds = new Set<number>();
  for (const targetId of new Set(
    mappings.flatMap((m) => (m.action === "merge" && m.targetSupplierId !== null ? [m.targetSupplierId] : []))
  )) {
    const members = mappings.filter((m) => m.action === "merge" && m.targetSupplierId === targetId);
    const taxIds = new Set(
      [
        realTax(target.find((s) => s.id === targetId)?.taxId ?? null),
        ...members.map((m) => realTax(source.find((s) => s.id === m.sourceSupplierId)?.taxId ?? null)),
      ].filter(Boolean)
    );
    if (taxIds.size > 1) for (const m of members) ambiguousMergeIds.add(m.sourceSupplierId);
  }
  return ambiguousMergeIds;
}

function supplierTransferRow(ctx: SupplierRowContext, m: MappingResult) {
  const { data, request, transferredIds, target, ambiguousMergeIds, byId, master, voucherById, duplicateIds, closed } =
    ctx;
  const d = data.documents;
  const currency = (id: number) => data.topology.find((c) => c.id === id)?.baseCurrency ?? null;
  const s = defined(master.get(m.sourceSupplierId), `source supplier ${m.sourceSupplierId}`);
  const t =
    m.targetSupplierId === null
      ? null
      : defined(master.get(m.targetSupplierId), `target supplier ${m.targetSupplierId}`);
  const sb = byId.get(s.id);
  const tb = t ? byId.get(t.id) : null;
  if (!sb || (t && !tb)) throw new Error("Missing supplier balance evidence");
  const supplierIds = new Set([s.id, ...(t ? [t.id] : [])]);
  const tagged = d.entries.filter((e) => e.supplierId !== null && supplierIds.has(e.supplierId));
  const relevantVouchers = tagged.map((e) => voucherById.get(e.voucherId));
  const ledgerBasisMismatch = data.controls.some((c) =>
    c.ledger.some(
      (l) => l.kind === "supplier" && l.id !== null && supplierIds.has(l.id) && l.closing !== l.historicalBaseClosing
    )
  );
  const reasons = supplierTransferHoldReasons({
    source: s,
    target: t,
    sourceBalances: sb.balanceByPostingCompany,
    targetBalances: tb?.balanceByPostingCompany ?? [],
    postingDate: request.postingDate,
    sourceCurrency: currency(data.erpCompanyId),
    targetCurrency: currency(data.propertiesCompanyId),
    sourceOpeningCurrency: s.openingCurrency,
    targetOpeningCurrency: t?.openingCurrency ?? null,
    issues: data.analysis.issues
      .filter((i) => i.supplierId !== undefined && supplierIds.has(i.supplierId))
      .map((i) => i.code),
    futureOrOptional: relevantVouchers.some(
      (v) => !v || (!v.deletedAt && (v.optional || (v.effectiveDate ?? v.voucherDate) > request.postingDate))
    ),
    duplicates: tagged.some((e) => duplicateIds.has(e.voucherId)),
    closed,
    previouslyTransferred: transferredIds.includes(s.id),
    ledgerBasisMismatch,
  });
  // Internal/deleted masters may only be held. Never infer an external creditor from a label.
  if (m.action === "hold") reasons.push("operator-hold");
  if (!s.active && m.action !== "hold") reasons.push("inactive-source-supplier-review");
  if (ambiguousMergeIds.has(s.id)) reasons.push("conflicting-tax-identities-in-merge-group");
  if (
    m.action === "create" &&
    target.some((candidate) => candidate.code.trim().toLowerCase() === s.code.trim().toLowerCase())
  )
    reasons.push("target-supplier-code-collision");
  if (m.action === "create" && sb.matchCandidates.length)
    reasons.push("existing-supplier-candidate-needs-merge-review");
  const balance = sb.balanceByPostingCompany.find((c) => c.companyId === data.erpCompanyId)?.canonical ?? "0.00";
  const targetBefore =
    tb?.balanceByPostingCompany.find((c) => c.companyId === data.propertiesCompanyId)?.canonical ?? "0.00";
  return {
    mapping: m,
    sourceSupplierId: s.id,
    sourceName: s.name,
    targetSupplierId: t?.id ?? null,
    balance,
    targetBefore,
    heldReasons: [...new Set(reasons)].sort(),
    legs: supplierTransferLegs(balance),
  };
}

export function prepareSupplierTransferPlan(
  baseline: CutoverBaseline,
  request: SupplierTransferRequest,
  transferredIds: readonly number[] = []
) {
  if (baseline.digest !== request.baselineDigest) throw new Error("Stale supplier baseline; capture again");
  const { data } = baseline;
  if (!validCutoverDate(request.postingDate) || request.postingDate !== data.asOf)
    throw new Error("Posting date must equal the reviewed baseline date");
  if (request.reason.trim().length < 10 || request.reason.length > 1000)
    throw new Error("A documented cutover reason is required");
  const d = data.documents;
  const source = d.supplierMasters.filter((s) => s.companyId === data.erpCompanyId);
  const target = d.supplierMasters.filter((s) => s.companyId === data.propertiesCompanyId);
  const mapping = validateSupplierMappings(source, target, request.mappings, data.analysis.internalSupplierIds);
  const ambiguousMergeIds = ambiguousMergeSupplierIds(mapping.mappings, source, target);
  const byId = new Map(data.analysis.supplierRows.map((s) => [s.supplierId, s]));
  const master = new Map(d.supplierMasters.map((s) => [s.id, s]));
  const voucherById = new Map(d.voucherRows.map((v) => [v.id, v]));
  const duplicateIds = new Set(
    data.analysis.duplicateIdentityCandidates.flatMap((c) => c.markers.map((m) => m.voucherId))
  );
  const closed =
    data.analysis.closedCompanyIds.includes(data.erpCompanyId) ||
    data.analysis.closedCompanyIds.includes(data.propertiesCompanyId);
  const ctx = {
    data,
    request,
    transferredIds,
    target,
    ambiguousMergeIds,
    byId,
    master,
    voucherById,
    duplicateIds,
    closed,
  };
  const rows = mapping.mappings.map((m) => supplierTransferRow(ctx, m));
  const ready = rows.filter((r) => r.heldReasons.length === 0);
  const total = ready.reduce((sum, row) => sum.plus(exactAmount(row.balance)), exactAmount("0")).toFixed(2);
  const plan = {
    version: "supplier-centralization-v2",
    baselineDigest: baseline.digest,
    propertiesCompanyId: data.propertiesCompanyId,
    erpCompanyId: data.erpCompanyId,
    postingDate: request.postingDate,
    reason: request.reason.trim(),
    rows,
    unresolvedSourceSupplierIds: mapping.unresolvedSourceSupplierIds,
    readySupplierIds: ready.map((r) => r.sourceSupplierId),
    signedTransferTotal: total,
    bridgeProjection: projectSupplierTransferBridge(ready),
    noCashOrStockChange: true,
    noOpeningBalanceEdit: true,
    postingAuthorized: false,
  };
  return { digest: auditDigest(plan), data: plan };
}
