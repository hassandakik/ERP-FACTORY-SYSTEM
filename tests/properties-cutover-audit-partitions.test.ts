import { describe, expect, it } from "vitest";
import { collectAuditPartitions } from "../server/services/intercompany/payment-core/collectAuditPartitions";

describe("historical audit keyset evidence", () => {
  const rows = Array.from({ length: 97689 }, (_, i) => ({ id: i * 2 + 1 }));
  it("collects a production-sized manifest without truncation or gaps", async () => {
    const calls: number[] = [];
    const result = await collectAuditPartitions("movements", async (after, size) => {
      calls.push(size);
      return rows.filter(row => row.id > after).slice(0, size);
    }, row => row.id);
    expect(result).toEqual(rows);
    expect(Math.max(...calls)).toBeLessThanOrEqual(5000);
    expect(calls.length).toBeGreaterThan(1);
  });
  it("probes an exact boundary and rejects a row beyond it", async () => {
    const exact = [{ id: 2 }, { id: 4 }, { id: 6 }, { id: 8 }];
    const read = async (after: number, size: number) => exact.filter(row => row.id > after).slice(0, size);
    expect(await collectAuditPartitions("exact", read, row => row.id, 4, 2)).toEqual(exact);
    await expect(collectAuditPartitions("overflow", read, row => row.id, 3, 2)).rejects.toThrow("no partial manifest");
  });
  it("refuses repeated, unordered and oversized pages", async () => {
    await expect(collectAuditPartitions("repeat", async () => [{id: 2}, {id: 2}], row => row.id)).rejects.toThrow("Unordered");
    await expect(collectAuditPartitions("reverse", async () => [{id: 3}, {id: 1}], row => row.id)).rejects.toThrow("Unordered");
    await expect(collectAuditPartitions("oversize", async () => [{id: 1}, {id: 2}], row => row.id, 5, 1)).rejects.toThrow("Oversized");
  });
});
