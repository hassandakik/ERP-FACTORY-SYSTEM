/**
 * Direct readers of the saved exchange-rate tables may only disappear (audit
 * item 4.5).
 *
 * Rates are read through server/services/fx/exchangeRateService.ts (the
 * fx_rate_quotes store, one convention). scripts/audit-direct-fx-rate-readers.mjs
 * finds every other statement that reads exchange_rates, factory_fx_rates or
 * fx_rate_quotes; the reviewed remainder is listed per file in
 * direct-fx-rate-readers.remaining.json. A new reader, or a new read in a listed
 * file, fails here: use the rate service instead. When a reader moves, lower its
 * count (or drop the file) in the JSON so the list keeps matching the code.
 */
import { describe, expect, it } from "vitest";

// @ts-expect-error - plain ESM audit script shared with the command line.
import { directRateReaderCounts, findDirectRateReaders } from "../scripts/audit-direct-fx-rate-readers.mjs";
import remaining from "./direct-fx-rate-readers.remaining.json";

const sites = findDirectRateReaders() as Array<{ table: string; file: string; line: number }>;
const measured = directRateReaderCounts(sites) as Record<string, number>;
const allowed = remaining as Record<string, number>;

describe("direct exchange-rate readers", () => {
  it("finds the readers it is meant to count", () => {
    // If the scan stops matching, every ceiling below passes for the wrong reason.
    expect(sites.some((site) => site.table === "exchange_rates")).toBe(true);
    expect(sites.some((site) => site.table === "factory_fx_rates")).toBe(true);
  });

  it("adds no reader beyond the reviewed remainder", () => {
    const added = Object.entries(measured)
      .filter(([file, count]) => count > (allowed[file] ?? 0))
      .map(([file, count]) => `${file} reads rates directly ${count} times (allowed ${allowed[file] ?? 0})`);
    expect(added).toEqual([]);
  });

  it("keeps the remainder list exact, so a moved reader lowers it", () => {
    const stale = Object.entries(allowed)
      .filter(([file, ceiling]) => (measured[file] ?? 0) < ceiling)
      .map(([file, ceiling]) => `${file} now has ${measured[file] ?? 0}, listed ${ceiling}`);
    expect(stale).toEqual([]);
  });
});
