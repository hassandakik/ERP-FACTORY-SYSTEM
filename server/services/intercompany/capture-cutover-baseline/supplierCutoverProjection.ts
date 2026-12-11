import { exactAmount, type SupplierMapping } from "../payment-core/cutoverAuditCore";

type Balance = { supplierId: number; total: string };

/** Projection only: each signed payable/advance is conserved. Actual ledger
 * bridge, cross-company allocation and duplicate disposition are later approvals. */
export function buildSupplierBalanceProjection(source: readonly Balance[], target: readonly Balance[], mappings: readonly SupplierMapping[]) {
  const bySource = new Map(source.map((row) => [row.supplierId, row]));
  const destinations = new Map(target.map((row) => [
    `existing:${row.supplierId}`,
    { targetSupplierId: row.supplierId as number | null, createdFromSupplierId: null as number | null,
      before: exactAmount(row.total), incoming: exactAmount("0"), sourceSupplierIds: [] as number[] },
  ]));
  const transferred = new Set<number>();
  for (const m of mappings) {
    if (m.action === "hold") continue;
    const supplier = bySource.get(m.sourceSupplierId);
    if (!supplier || transferred.has(m.sourceSupplierId)) throw new Error("Invalid or duplicate source balance");
    const key = m.action === "merge" ? `existing:${m.targetSupplierId}` : `new:${m.sourceSupplierId}`;
    let row = destinations.get(key);
    if (!row && m.action === "create") {
      row = { targetSupplierId: null, createdFromSupplierId: m.sourceSupplierId, before: exactAmount("0"), incoming: exactAmount("0"), sourceSupplierIds: [] };
      destinations.set(key, row);
    }
    if (!row) throw new Error("Missing target balance");
    row.incoming = row.incoming.plus(exactAmount(supplier.total));
    row.sourceSupplierIds.push(supplier.supplierId);
    transferred.add(supplier.supplierId);
  }
  const sourceRows = source.map((s) => ({
    supplierId: s.supplierId, before: s.total, projectedAfter: transferred.has(s.supplierId) ? "0.00" : s.total,
  }));
  const targetRows = [...destinations.values()].map((row) => ({
    targetSupplierId: row.targetSupplierId, createdFromSupplierId: row.createdFromSupplierId,
    sourceSupplierIds: row.sourceSupplierIds.sort((a, b) => a - b),
    before: row.before.toFixed(2), incoming: row.incoming.toFixed(2), projectedAfter: row.before.plus(row.incoming).toFixed(2),
  }));
  const before = [...sourceRows, ...targetRows].reduce((sum, row) => sum.plus(exactAmount(row.before)), exactAmount("0"));
  const after = [...sourceRows, ...targetRows].reduce((sum, row) => sum.plus(exactAmount(row.projectedAfter)), exactAmount("0"));
  if (!before.eq(after)) throw new Error("Supplier balance conservation failed");
  return { sourceRows, targetRows, before: before.toFixed(2), after: after.toFixed(2), difference: "0.00",
    assumption: "No duplicate adjustments or existing intercompany opening balance edits; no posting authorization" };
}
