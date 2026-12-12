#!/usr/bin/env node
// Candidate inventory, not an automated migration. Review the amount basis:
// original-currency documents, native cash and posting inputs MUST NOT be
// blindly converted as if they were USD accounting measures.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const rootArg = process.argv.slice(2).find(arg => arg.startsWith("--root="));
const root = resolve(rootArg ? rootArg.slice(7) : process.cwd());
const summaryOnly = process.argv.includes("--summary");
const patterns = [
  ["fixed historical USD", /\bformatHistoricalBaseAmount\b/],
  ["explicit USD helper", /\bformatUsd\s*\(/],
  ["explicit currency formatter", /\bformatMoneyDisplay\s*\(|<MoneyAmount\b|\bformatNativeMoney\s*\(/],
  ["raw selected-currency amount", /\bformatAmountRaw\b/],
  ["fixed dollar text", /\$\s*\$\{[^}]*\}|["'`]\$\s*["'`]|>\s*\$\s*\{/],
  ["transaction currency", /\bformatTransactionAmount\b/],
  ["explicit USD configuration", /\b(?:currencyCode|currency)\s*:\s*["']USD["']/],
  ["USD column label", /(?:\(USD\)|\bUSD equivalent\b|\bUSD total\b)/i],
  ["hardcoded currency sign", /["'`]\s*(?:CFA|ZMW|USD|US\$|K)\s*["'`]\s*\+|(?:CFA|ZMW|USD|US\$|K)\s*\$\{/],
  ["Intl currency option", /style\s*:\s*["'`]currency["'`]/],
  ["potential amount precision", /(?:amount|balance|price|cost|value|total|rate|profit)[\w.]*\s*\.toFixed\s*\(/i],
];
const scopes = ["client/src", "server", "shared"];
const candidates = [];
const counts = {};
const scopeCounts = {};
let filesScanned = 0;
let exportCandidates = 0;
function scan(dir, scope) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory() && !["node_modules", "dist", "__tests__", "tests", "fixtures"].includes(entry.name)) scan(path, scope);
    else if (entry.isFile() && /\.[cm]?[jt]sx?$/.test(path) && !/\.(test|spec)\.[cm]?[jt]sx?$/.test(path)) {
      filesScanned++;
      const exportSurface = /export|pdf|print|whatsapp|wasend|wahtml/i.test(path);
      for (const [index, line] of readFileSync(path, "utf8").split("\n").entries()) {
        const matches = patterns.filter(([, pattern]) => pattern.test(line)).map(([label]) => label);
        if (!matches.length) continue;
        candidates.push({ path: relative(root, path), line: index + 1, scope, exportSurface, candidates: matches, source: line.trim() });
        scopeCounts[scope] = (scopeCounts[scope] ?? 0) + 1;
        if (exportSurface) exportCandidates++;
        for (const label of matches) counts[label] = (counts[label] ?? 0) + 1;
      }
    }
  }
}
const missingScopes = [];
for (const scope of scopes) {
  if (existsSync(join(root, scope))) scan(join(root, scope), scope);
  else missingScopes.push(scope);
}
if (!filesScanned) throw new Error("No source files scanned; run from the repository root");
const result = { filesScanned, candidateCount: candidates.length, exportCandidates, missingScopes, scopeCounts, counts };
console.log(JSON.stringify(summaryOnly ? result : { ...result, candidates }, null, 2));
