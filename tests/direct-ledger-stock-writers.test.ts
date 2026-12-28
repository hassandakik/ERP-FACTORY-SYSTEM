/**
 * Direct writers of the balance tables may only disappear (audit items 3.6 and
 * 3.7).
 *
 * `inventory` belongs to the ERP inventory service, `voucher_entries` to the
 * posting engine, `factory_bales` and `factory_raw_stock` to the Factory stock
 * state service. scripts/audit-direct-ledger-stock-writers.mjs finds every
 * other statement that writes one of them; the reviewed remainder is listed,
 * per table and file, in direct-ledger-stock-writers.remaining.json. A new
 * writer, or a new write in a listed file, fails here: route it through the
 * owning service instead. When a writer is converted, lower its count (or drop
 * the file) in the JSON so the list keeps matching the code.
 */
import { describe, expect, it } from "vitest";

import { directWriterCounts, findDirectWriters, OWNED_TABLES } from "../scripts/audit-direct-ledger-stock-writers.mjs";
import remaining from "./direct-ledger-stock-writers.remaining.json";

type Counts = Record<string, Record<string, number>>;

const sites = findDirectWriters() as Array<{ table: string; file: string; line: number }>;
const measured = directWriterCounts(sites) as Counts;
const allowed = remaining as Counts;

describe("direct balance-table writers", () => {
  it("finds the writers it is meant to count", () => {
    // If the scan stops matching, every ceiling below passes for the wrong reason.
    // So the writes of the owning modules must be seen for every table, also once
    // no other writer of that table is left.
    const all = findDirectWriters({ includeOwners: true }) as typeof sites;
    for (const [table, { owners }] of Object.entries(OWNED_TABLES as Record<string, { owners: string[] }>)) {
      expect(all.some((site) => site.table === table && owners.includes(site.file))).toBe(true);
    }
    expect(sites.some((site) => site.table === "voucher_entries")).toBe(true);
  });

  it("adds no writer beyond the reviewed remainder", () => {
    const added: string[] = [];
    for (const [table, files] of Object.entries(measured)) {
      for (const [file, count] of Object.entries(files)) {
        const ceiling = allowed[table]?.[file] ?? 0;
        if (count > ceiling) {
          const lines = sites.filter((s) => s.table === table && s.file === file).map((s) => s.line);
          added.push(`${table}: ${file} has ${count} direct writes (allowed ${ceiling}) at lines ${lines.join(", ")}`);
        }
      }
    }
    expect(added).toEqual([]);
  });

  it("keeps the remainder list exact, so a converted writer lowers it", () => {
    const stale: string[] = [];
    for (const [table, files] of Object.entries(allowed)) {
      for (const [file, ceiling] of Object.entries(files)) {
        const count = measured[table]?.[file] ?? 0;
        if (count < ceiling) stale.push(`${table}: ${file} now has ${count}, listed ${ceiling}`);
      }
    }
    expect(stale).toEqual([]);
  });
});
