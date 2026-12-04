import { describe, expect, it } from "vitest";
import { indexSupplierRows, indexSupplierTransfers } from "../server/routes/factory/suppliers/balance/indexSupplierRows";

describe("request-local supplier indexes", () => {
  it("matches the prior filter exactly, preserving source order and duplicate rows", () => {
    const rows = [
      { id: 1, supplierId: 3 }, { id: 2, supplierId: null },
      { id: 3, supplierId: 7 }, { id: 4, supplierId: 3 }, { id: 4, supplierId: 3 },
      { id: 5, supplierId: undefined },
    ];
    const indexed = indexSupplierRows(rows, (row) => row.supplierId);
    for (const id of [3, 7, 9]) {
      expect(indexed.get(id) ?? []).toEqual(rows.filter((row) => row.supplierId === id));
    }
    expect([...indexed.keys()]).toEqual([3, 7]);
  });

  it("includes both FX parties, never duplicates self-transfers, and preserves transfer ordering", () => {
    const rows = [
      { id: 1, fromSupplierId: 3, toSupplierId: 7 },
      { id: 2, fromSupplierId: 3, toSupplierId: 3 },
      { id: 3, fromSupplierId: 7, toSupplierId: 3 },
      { id: 4, fromSupplierId: null, toSupplierId: 7 },
      { id: 5, fromSupplierId: null, toSupplierId: null },
    ];
    const indexed = indexSupplierTransfers(rows);
    for (const id of [3, 7, 9]) {
      expect(indexed.get(id) ?? []).toEqual(
        rows.filter((row) => row.fromSupplierId === id || row.toSupplierId === id)
      );
    }
  });
});
