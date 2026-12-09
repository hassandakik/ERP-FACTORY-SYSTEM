import { describe, expect, it } from "vitest";

import {
  compareRawApiUrls,
  countRawApiUrls,
  measureRawApiUrls,
  totalRawApiUrls,
} from "../scripts/audit-client-api-urls.mjs";
import { readRatchet } from "../scripts/lib/ratchets.mjs";

describe("client API URL ratchet", () => {
  it("counts string and template literals that start with /api/", () => {
    const source = [
      'useQuery({ queryKey: ["/api/locations"] });',
      "fetch('/api/suppliers?limit=50');",
      'apiRequest("PATCH", `/api/stock-items/${id}`, body);',
      'const label = "see /api/docs";',
      "useQuery({ queryKey: [API.locations.list.path] });",
    ].join("\n");
    expect(countRawApiUrls(source)).toBe(3);
  });

  it("fails a file that gains a URL or a new file with any", () => {
    expect(compareRawApiUrls({ "a.tsx": 2, "b.tsx": 1 }, { "a.tsx": 2 })).toEqual([
      { file: "b.tsx", count: 1, allowed: 0 },
    ]);
    expect(compareRawApiUrls({ "a.tsx": 3 }, { "a.tsx": 2 })).toEqual([{ file: "a.tsx", count: 3, allowed: 2 }]);
    expect(compareRawApiUrls({ "a.tsx": 1 }, { "a.tsx": 2 })).toEqual([]);
  });

  it("does not count the endpoint registry itself", () => {
    expect(Object.keys(measureRawApiUrls()).filter((file) => file.startsWith("client/src/lib/api/"))).toEqual([]);
  });

  it("holds the client to its reviewed baseline, and the recorded total matches the files", () => {
    const baseline = readRatchet("client-api-url-ratchet") as { total: number; files: Record<string, number> };
    expect(compareRawApiUrls(measureRawApiUrls(), baseline.files)).toEqual([]);
    expect(totalRawApiUrls(baseline.files)).toBe(baseline.total);
  });
});
