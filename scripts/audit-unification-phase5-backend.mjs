#!/usr/bin/env node
/**
 * Read-only backend consolidation census. No DB connection or production access.
 * Usage: node scripts/audit-unification-phase5-backend.mjs [--root path] [--json path]
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { relative, resolve, join } from "node:path";

const argv = process.argv.slice(2);
function argValue(flag, fallback) {
  const index = argv.indexOf(flag);
  return index < 0 ? fallback : argv[index + 1];
}
const root = resolve(argValue("--root", "server"));
const output = argValue("--json", null);
const ignore = new Set(["node_modules", ".git", "dist", "build", "coverage", "__generated__"]);
const files = [];
function visit(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (ignore.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) visit(path);
    else if (entry.isFile() && /\.(?:ts|tsx|js|mjs|cjs)$/.test(entry.name)) files.push(path);
  }
}
visit(root);

const routePattern = /\b(?:app|router)\.(get|post|put|patch|delete)\s*\(\s*["'` ]([^"'`]+)["'`]/g;
const writePattern = /\b(?:db|tx|executor|transaction|client|trx)\s*\.\s*(insert|update|delete)\s*\(/g;
const exportFunctionPattern = /\bexport\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g;
const symbols = new Map();
const routes = new Map();
const directWriters = [];
let lines = 0;
for (const file of files) {
  const path = relative(root, file).replaceAll("\\", "/");
  const text = readFileSync(file, "utf8");
  lines += text.split("\n").length;
  for (const match of text.matchAll(exportFunctionPattern)) {
    const group = symbols.get(match[1]) ?? [];
    group.push(path);
    symbols.set(match[1], group);
  }
  for (const match of text.matchAll(routePattern)) {
    const key = `${match[1].toUpperCase()} ${match[2]}`;
    const group = routes.get(key) ?? [];
    group.push(path);
    routes.set(key, group);
  }
  if (path.includes("routes/") || path.includes("edge/")) {
    for (const match of text.matchAll(writePattern)) {
      const line = text.slice(0, match.index).split("\n").length;
      directWriters.push({ path, line, executor: match[0].split(".")[0].trim(), operation: match[1] });
    }
  }
}
const duplicateExportNames = [...symbols]
  .filter(([name, paths]) => paths.length > 1 && !["registerRoutes", "register"].includes(name))
  .map(([name, paths]) => ({ name, paths: [...new Set(paths)].sort() }))
  .sort((a, b) => a.name.localeCompare(b.name));
const duplicateRoutes = [...routes]
  .filter(([, paths]) => paths.length > 1)
  .map(([route, paths]) => ({ route, paths: [...new Set(paths)].sort() }))
  .sort((a, b) => a.route.localeCompare(b.route));
const report = {
  sourceRoot: root,
  generatedAt: new Date().toISOString(),
  counts: {
    sourceFiles: files.length,
    sourceLines: lines,
    registeredRouteSignatures: routes.size,
    duplicateRouteSignatures: duplicateRoutes.length,
    duplicateExportNames: duplicateExportNames.length,
    routeAndEdgeDirectWrites: directWriters.length,
  },
  duplicateRoutes,
  duplicateExportNames,
  directWriters,
  note: "Static leads only. A duplicate route signature or direct write is NOT proof of a defect. Inspect registration, transactions and company permissions before editing.",
};
const json = JSON.stringify(report, null, 2) + "\n";
if (output) writeFileSync(resolve(output), json);
else process.stdout.write(json);
