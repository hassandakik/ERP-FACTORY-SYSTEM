/**
 * parseFloat is forbidden in server/ and shared/ source (tests excluded).
 * parseFloat turns numeric(...) money strings into binary floats, and sums of
 * those drift by fractions of a cent; money is parsed and summed with
 * server/lib/money.ts (toMoney/sumMoney) instead.
 *
 * This replaced the float-money ratchet once its baseline reached zero: there
 * is no allowance file, so any parseFloat( in scope fails.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();

function parseFloatCallSites(): Record<string, number> {
  // CI checks the repository out as a tarball without .git, so walk the tree
  // instead of asking git for the file list.
  const tracked = ["server", "shared"]
    .flatMap((dir) =>
      (fs.readdirSync(path.join(root, dir), { recursive: true }) as string[]).map((file) =>
        path.posix.join(dir, file.split(path.sep).join("/"))
      )
    )
    .filter((file) => /\.(ts|tsx|mjs)$/.test(file) && !file.includes(".test."));
  const counts: Record<string, number> = {};
  for (const file of tracked) {
    const matches = fs.readFileSync(path.join(root, file), "utf8").match(/\bparseFloat\(/g);
    if (matches?.length) counts[file] = matches.length;
  }
  return counts;
}

describe("no float money", () => {
  it("has no parseFloat call in server/ or shared/ source", () => {
    const found = Object.entries(parseFloatCallSites()).map(([file, count]) => `${file}: ${count}`);
    expect(found, "Use toMoney/sumMoney from server/lib/money.ts instead of parseFloat").toEqual([]);
  });
});
