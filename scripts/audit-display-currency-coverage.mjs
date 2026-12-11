#!/usr/bin/env node
// Candidate inventory, not an automated migration. Explicit currency fields may
// represent contract prices, transaction receipts, foreign company amounts or
// posting inputs and must not be changed without reviewing their data basis.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const patterns = [
  ["fixed historical USD", /\bformatHistoricalBaseAmount\b/],
  ["explicit USD helper", /\bformatUsd\s*\(/],
  ["explicit currency formatter", /\bformatMoneyDisplay\s*\(|<MoneyAmount\b/],
  ["raw selected-currency amount", /\bformatAmountRaw\b/],
  ["fixed dollar text", /\$\s*\{[^}]*\.toFixed\(/],
  ["transaction currency", /\bformatTransactionAmount\b/],
];
const results = [];
function scan(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) scan(path);
    else if (/\.tsx?$/.test(path) && !/\.(test|spec)\.tsx?$/.test(path)) {
      for (const [index, line] of readFileSync(path, "utf8").split("\n").entries()) {
        const candidates = patterns.filter(([, pattern]) => pattern.test(line)).map(([label]) => label);
        if (candidates.length) results.push({ path, line: index + 1, candidates, source: line.trim() });
      }
    }
  }
}
scan("client/src/pages");
scan("client/src/components");
console.log(JSON.stringify({ candidateCount: results.length, candidates: results }, null, 2));
