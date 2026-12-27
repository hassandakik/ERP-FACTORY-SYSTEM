import { describe, expect, it } from "vitest";
import {
  indexSupplierRows,
  indexSupplierTransfers,
} from "../server/services/factory/suppliers/balance/indexSupplierRows";

describe("request-local supplier indexes", () => {
  it("matches the prior filter exactly, preserving source order and duplicate rows", () => {
    const rows = [
      { id: 1, supplierId: 3 },
      { id: 2, supplierId: null },
      { id: 3, supplierId: 7 },
      { id: 4, supplierId: 3 },
      { id: 4, supplierId: 3 },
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
      expect(indexed.get(id) ?? []).toEqual(rows.filter((row) => row.fromSupplierId === id || row.toSupplierId === id));
    }
  });

  it("preserves all supplier memberships on a large deterministic mixed-ownership dataset", () => {
    const supplierCount = 180;
    const rows = Array.from({ length: 7200 }, (_, index) => ({
      sequence: index,
      supplierId: index % 13 === 0 ? null : ((index * 37) % supplierCount) + 1,
    }));
    const indexed = indexSupplierRows(rows, (row) => row.supplierId);
    for (let supplierId = 1; supplierId <= supplierCount; supplierId++) {
      expect(indexed.get(supplierId) ?? []).toEqual(rows.filter((row) => row.supplierId === supplierId));
    }
    expect([...indexed.values()].flat()).toHaveLength(rows.filter((row) => row.supplierId != null).length);
    expect(indexed.has(0)).toBe(false);
  });

  it("matches directional transfer membership across null, self, and cross-supplier transfers", () => {
    const supplierCount = 120;
    const rows = Array.from({ length: 4800 }, (_, index) => {
      const fromSupplierId = index % 17 === 0 ? null : ((index * 29) % supplierCount) + 1;
      const toSupplierId =
        index % 19 === 0 ? null : index % 11 === 0 ? fromSupplierId : ((index * 31 + 7) % supplierCount) + 1;
      return { sequence: index, fromSupplierId, toSupplierId };
    });
    const indexed = indexSupplierTransfers(rows);
    for (let supplierId = 1; supplierId <= supplierCount; supplierId++) {
      expect(indexed.get(supplierId) ?? []).toEqual(
        rows.filter((row) => row.fromSupplierId === supplierId || row.toSupplierId === supplierId)
      );
    }
    const expectedMemberships = rows.reduce(
      (total, row) => total + new Set([row.fromSupplierId, row.toSupplierId].filter((id) => id != null)).size,
      0
    );
    const actualMemberships = [...indexed.values()].reduce((total, bucket) => total + bucket.length, 0);
    expect(actualMemberships).toBe(expectedMemberships);
    expect(indexed.has(0)).toBe(false);
  });
});
