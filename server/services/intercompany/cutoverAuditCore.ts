import { createHash } from "node:crypto";
import { MoneyDecimal } from "../../lib/money";

export const BASELINE_VERSION = "properties-cutover-audit-v3";
export const MAX_EVIDENCE_ROWS = 50_000;

export function boundedEvidence<T>(rows: T[], name: string): T[] {
  if (rows.length > MAX_EVIDENCE_ROWS) throw new Error(`Evidence limit exceeded for ${name}; no partial manifest may be approved`);
  return rows;
}

export function validCutoverDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Sort object keys but retain array ordering; collectors must order all row sets by stable IDs. */
export function canonicalAuditJson(value: unknown): string {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number" && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalAuditJson).join(",") + "]";
  if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    return "{" + Object.keys(record).sort().map((key) => JSON.stringify(key) + ":" + canonicalAuditJson(record[key])).join(",") + "}";
  }
  throw new Error("Unsupported manifest value");
}

export function auditDigest(value: unknown): string {
  return createHash("sha256").update(canonicalAuditJson(value), "utf8").digest("hex");
}

export function exactAmount(value: string) {
  if (!/^-?\d+(?:\.\d{1,10})?$/.test(value)) throw new Error("Unresolved financial amount");
  return new MoneyDecimal(value);
}

export type SupplierIdentity = {
  id: number;
  companyId: number;
  code: string;
  name: string;
  taxId: string | null;
  active: boolean;
  deleted: boolean;
};

const norm = (v: string | null) => (v ?? "").trim().toLowerCase().replace(/\s+/g, " ");

export function supplierIdentityCandidates(source: SupplierIdentity, targets: readonly SupplierIdentity[]) {
  return targets.filter((target) => target.companyId !== source.companyId && !target.deleted && target.active).flatMap((target) => {
    const tax = norm(source.taxId);
    const otherTax = norm(target.taxId);
    const sameTax = Boolean(tax && tax === otherTax);
    const sameName = Boolean(norm(source.name) && norm(source.name) === norm(target.name));
    const sameCode = Boolean(norm(source.code) && norm(source.code) === norm(target.code));
    if (!sameTax && !sameName && !sameCode) return [];
    return [{
      supplierId: target.id,
      reason: sameTax ? "tax-id-candidate" : sameName ? "name-candidate" : "code-candidate",
      conflictingTaxIds: Boolean(tax && otherTax && tax !== otherTax),
    }];
  }).sort((a, b) => a.supplierId - b.supplierId);
}

export type SupplierMapping = {
  sourceSupplierId: number;
  action: "merge" | "create" | "hold";
  targetSupplierId: number | null;
  evidence: string;
};

/** Even a unique matching name/tax ID is only a suggestion, never an approved mapping. */
export function validateSupplierMappings(
  source: readonly SupplierIdentity[],
  target: readonly SupplierIdentity[],
  mappings: readonly SupplierMapping[],
  internalSupplierIds: readonly number[] = []
) {
  const bySource = new Map(source.map((s) => [s.id, s]));
  const byTarget = new Map(target.map((s) => [s.id, s]));
  const seen = new Set<number>();
  const internal = new Set(internalSupplierIds);
  const result = mappings.map((m) => {
    const s = bySource.get(m.sourceSupplierId);
    if (!s || seen.has(m.sourceSupplierId)) throw new Error("Unknown or repeated source supplier");
    seen.add(m.sourceSupplierId);
    if (!m.evidence.trim() || m.evidence.length > 1000) throw new Error("Mapping requires explicit documentary evidence");
    if ((internal.has(s.id) || s.deleted) && m.action !== "hold") {
      throw new Error("Internal or deleted supplier requires separate accounting review");
    }
    if (m.action === "merge") {
      const t = m.targetSupplierId === null ? undefined : byTarget.get(m.targetSupplierId);
      if (!t || t.deleted || !t.active || t.companyId === s.companyId) throw new Error("Invalid Properties supplier target");
      if (norm(s.taxId) && norm(t.taxId) && norm(s.taxId) !== norm(t.taxId)) throw new Error("Conflicting supplier tax IDs require separate identity review");
    } else if (m.targetSupplierId !== null) throw new Error("Only a merge can name an existing supplier");
    return { ...m, evidence: m.evidence.trim() };
  }).sort((a, b) => a.sourceSupplierId - b.sourceSupplierId);
  return {
    mappings: result,
    unresolvedSourceSupplierIds: source.filter((s) => !seen.has(s.id)).map((s) => s.id).sort((a, b) => a - b),
    heldSourceSupplierIds: result.filter((m) => m.action === "hold").map((m) => m.sourceSupplierId),
  };
}

export type ParentMarker = { companyId: number; voucherId: number; sourceType: string; sourceId: string; idempotencyKey: string };
export type HistoricalPo = { id: number; companyId: number; poNumber: string; voucherId: number | null };
export type ParentVoucher = { id: number; companyId: number; voucherType: string; optional: boolean; deletedAt: Date | null };

/** Resolve exact recorded provenance, never the new/current parent or narration. */
export function historicalParentLinks(pos: readonly HistoricalPo[], markers: readonly ParentMarker[], vouchers: readonly ParentVoucher[]) {
  const voucherById = new Map(vouchers.map((v) => [v.id, v]));
  const markerBySource = new Map<string, ParentMarker[]>();
  for (const marker of markers) {
    if (marker.sourceType !== "po-import" || marker.idempotencyKey !== "infra:po-import:" + marker.sourceId) continue;
    const found = markerBySource.get(marker.sourceId) ?? [];
    found.push(marker);
    markerBySource.set(marker.sourceId, found);
  }
  const poCounts = new Map<string, number>();
  for (const po of pos) {
    const key = `${po.companyId}:${po.poNumber}:parent-intercompany`;
    poCounts.set(key, (poCounts.get(key) ?? 0) + 1);
  }
  return pos.map((po) => {
    const key = `${po.companyId}:${po.poNumber}:parent-intercompany`;
    const candidates = markerBySource.get(key) ?? [];
    const localVoucher = po.voucherId === null ? undefined : voucherById.get(po.voucherId);
    const localValid = Boolean(localVoucher && localVoucher.companyId === po.companyId && localVoucher.voucherType === "Purchase" && !localVoucher.optional && !localVoucher.deletedAt);
    const valid = candidates.filter((marker) => {
      const voucher = voucherById.get(marker.voucherId);
      return voucher && voucher.companyId === marker.companyId && marker.companyId !== po.companyId &&
        voucher.voucherType === "Journal" && !voucher.optional && !voucher.deletedAt;
    });
    return {
      poId: po.id,
      companyId: po.companyId,
      markerCandidates: candidates,
      status: localValid && poCounts.get(key) === 1 && candidates.length === 1 && valid.length === 1 ? "recorded" : candidates.length ? "ambiguous-or-invalid" : "not-recorded",
      parentVoucherId: localValid && poCounts.get(key) === 1 && candidates.length === 1 && valid.length === 1 ? valid[0].voucherId : null,
      originalParentCompanyId: localValid && poCounts.get(key) === 1 && candidates.length === 1 && valid.length === 1 ? valid[0].companyId : null,
    };
  }).sort((a, b) => a.poId - b.poId);
}
