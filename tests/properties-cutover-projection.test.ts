import { describe, expect, it } from "vitest";
import { buildSupplierBalanceProjection } from "../server/services/intercompany/capture-cutover-baseline/supplierCutoverProjection";

describe("supplier cutover balance conservation", () => {
  it("merges payables and advances without changing the combined liability", () => {
    const result = buildSupplierBalanceProjection(
      [{ supplierId: 1, total: "-30000.00" }, { supplierId: 2, total: "750.01" }, { supplierId: 3, total: "0.00" }],
      [{ supplierId: 4, total: "-5000.00" }],
      [
        { sourceSupplierId: 1, action: "merge", targetSupplierId: 4, evidence: "verified" },
        { sourceSupplierId: 2, action: "merge", targetSupplierId: 4, evidence: "verified" },
        { sourceSupplierId: 3, action: "create", targetSupplierId: null, evidence: "verified" },
      ]
    );
    expect(result.before).toBe("-34249.99");
    expect(result.after).toBe(result.before);
    expect(result.targetRows[0].projectedAfter).toBe("-34249.99");
    expect(result.sourceRows.every((r) => r.projectedAfter === "0.00")).toBe(true);
  });
  it("keeps held balances and blocks duplicate sources or missing targets", () => {
    const s = [{ supplierId: 1, total: "1.01" }];
    const hold = { sourceSupplierId: 1, action: "hold" as const, targetSupplierId: null, evidence: "review" };
    expect(buildSupplierBalanceProjection(s, [], [hold]).sourceRows[0].projectedAfter).toBe("1.01");
    const create = { ...hold, action: "create" as const };
    expect(() => buildSupplierBalanceProjection(s, [], [create, create])).toThrow();
    expect(() => buildSupplierBalanceProjection(s, [], [{ ...hold, action: "merge", targetSupplierId: 99 }])).toThrow();
  });
});
