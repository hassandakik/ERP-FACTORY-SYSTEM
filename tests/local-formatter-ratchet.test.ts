import { describe, expect, it } from "vitest";

import {
  compareLocalFormatters,
  countLocalFormatters,
  measureLocalFormatters,
} from "../scripts/audit-local-formatters.mjs";
import { readRatchet } from "../scripts/lib/ratchets.mjs";

describe("local formatter ratchet", () => {
  it("counts Intl, toLocale* and date-fns format calls, including an aliased import", () => {
    const source = [
      'import { format as formatDay, parseISO } from "date-fns";',
      "const a = new Intl.NumberFormat('en-US').format(1);",
      "const b = amount.toLocaleString('en-US', { maximumFractionDigits: 2 });",
      "const c = day.toLocaleDateString('en-CA');",
      "const d = formatDay(parseISO(x), 'dd MMM yyyy');",
      "const e = other.format(1);",
    ].join("\n");
    expect(countLocalFormatters(source)).toBe(4);
    expect(countLocalFormatters('import { formatNumber } from "@/lib/format";\nformatNumber(1);')).toBe(0);
  });

  it("fails a file that gains a call or a new file with any", () => {
    expect(compareLocalFormatters({ "a.tsx": 2, "b.tsx": 1 }, { "a.tsx": 2 })).toEqual([
      { file: "b.tsx", count: 1, allowed: 0 },
    ]);
    expect(compareLocalFormatters({ "a.tsx": 3 }, { "a.tsx": 2 })).toEqual([{ file: "a.tsx", count: 3, allowed: 2 }]);
    expect(compareLocalFormatters({ "a.tsx": 1 }, { "a.tsx": 2 })).toEqual([]);
  });

  it("holds the client to its reviewed baseline", () => {
    const baseline = readRatchet("local-formatter-ratchet") as { files: Record<string, number> };
    expect(compareLocalFormatters(measureLocalFormatters(), baseline.files)).toEqual([]);
  });
});
