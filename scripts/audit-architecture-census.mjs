#!/usr/bin/env node
import fs from "node:fs";
import { builtinModules } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { classifySourceFile, countPhysicalLines, readSourceLinePolicy, sourceSizeBand } from "./audit-file-lines.mjs";
import { measureSource } from "./lib/architecture-metrics.mjs";
import { graphReport, numberedModule, rankFiles } from "./lib/architecture-ranking.mjs";
import { git, historyReport } from "./lib/architecture-history.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const astExtension = /\.(?:[cm]?[jt]s|[jt]sx)$/i;
const styleExtension = /\.(?:css|scss)$/i;
const builtins = new Set(builtinModules);
const assetExtension = /\.(?:css|scss|json|svg|png|jpe?g|gif|webp|ico|woff2?|ttf|otf|html|txt|md|wasm|mp3|mp4)$/i;

// Module specifiers TypeScript does not resolve on its own: Node built-ins and
// non-code assets (stylesheets, `?raw` imports, JSON, images). Returns null when
// the specifier is ordinary code that TypeScript should resolve.
function resolveNonCode(rootDir, importer, specifier) {
  const bare = specifier.replace(/^node:/, "");
  if (specifier.startsWith("node:") || builtins.has(bare) || builtins.has(bare.split("/")[0])) return { resolution: "builtin" };
  const [file] = specifier.split("?");
  const isAsset = specifier.includes("?") || assetExtension.test(file);
  if (!isAsset) return null;
  const candidates = file.startsWith(".")
    ? [path.resolve(path.dirname(importer), file)]
    : file.startsWith("@/")
      ? [path.join(rootDir, "client/src", file.slice(2))]
      : file.startsWith("@shared/")
        ? [path.join(rootDir, "shared", file.slice(8))]
        : [path.join(rootDir, "node_modules", file)];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) return { resolution: "unresolved" };
  const relative = path.relative(rootDir, found).split(path.sep).join("/");
  return { resolution: relative.startsWith("node_modules/") ? "external-or-untracked" : "asset", asset: relative };
}

// A bare package specifier TypeScript cannot resolve (no types, or a nested
// package such as desktop/ or training/ with its own manifest) is still a
// declared external dependency when the nearest package.json lists it.
const manifests = new Map();
function declaredDependency(rootDir, importer, specifier) {
  if (specifier.startsWith(".") || specifier.startsWith("/") || specifier.startsWith("@/") || specifier.startsWith("@shared/")) return false;
  const name = specifier.split("/").slice(0, specifier.startsWith("@") ? 2 : 1).join("/");
  for (let dir = path.dirname(importer); dir.startsWith(rootDir); dir = path.dirname(dir)) {
    const manifest = path.join(dir, "package.json");
    if (!manifests.has(manifest)) manifests.set(manifest, fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, "utf8")) : null);
    const pkg = manifests.get(manifest);
    if (pkg) return [pkg.dependencies, pkg.devDependencies, pkg.optionalDependencies, pkg.peerDependencies].some((deps) => deps && name in deps);
    if (dir === rootDir) break;
  }
  return false;
}

export function census(rootDir, policy, { historyLimit = 300 } = {}) {
  const names = git(rootDir, ["ls-files", "-z"]).split("\0").filter(Boolean).sort();
  const tracked = new Set(names);
  const dirty = git(rootDir, ["status", "--porcelain", "--untracked-files=no"]).trim();
  const configPath = path.join(rootDir, "tsconfig.json");
  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  if (config.error) throw new Error("Cannot read tsconfig.json");
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, rootDir);
  const cache = ts.createModuleResolutionCache(rootDir, (f) => f, parsed.options);
  const records = [], skipped = [];
  const host = ts.sys;
  for (const file of names) {
    const category = classifySourceFile(file, policy) ?? (astExtension.test(file) ? "other" : null);
    if (!category) continue;
    const absolute = path.join(rootDir, file);
    if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) { skipped.push({ file, reason: "missing-or-not-file" }); continue; }
    const content = fs.readFileSync(absolute, "utf8");
    if (content.includes("\0")) { skipped.push({ file, reason: "binary" }); continue; }
    const lines = countPhysicalLines(content);
    const measured = astExtension.test(file);
    const metrics = measured ? measureSource(file, content) : { functions: [], imports: [], classes: [], cloneCandidates: [], logicalStatementLines: null, dynamicUnknown: [], parseErrors: [] };
    for (const item of metrics.imports) {
      const nonCode = resolveNonCode(rootDir, absolute, item.specifier);
      if (nonCode) {
        item.target = null;
        item.resolution = nonCode.resolution;
        if (nonCode.asset) item.asset = nonCode.asset;
        continue;
      }
      const result = ts.resolveModuleName(item.specifier, absolute, parsed.options, host, cache).resolvedModule;
      const target = result && path.relative(rootDir, result.resolvedFileName).split(path.sep).join("/");
      item.target = target && tracked.has(target) && (classifySourceFile(target, policy) || astExtension.test(target)) ? target : null;
      item.resolution = item.target ? "internal" : result || declaredDependency(rootDir, absolute, item.specifier) ? "external-or-untracked" : "unresolved";
    }
    records.push({ file, category, lines, sizeBand: sourceSizeBand(lines, policy), analysis: measured ? "ast" : styleExtension.test(file) ? "style-size-only" : "size-only", ...metrics });
  }
  const byFile = new Set(records.map((r) => r.file));
  for (const r of records) for (const i of r.imports) if (i.target && !byFile.has(i.target)) { i.target = null; i.resolution = "unavailable"; }
  const graph = graphReport(records);
  const backlog = rankFiles(records, policy);
  const categories = {};
  const functions = { total: 0, overLength: 0, overCyclomatic: 0, overCognitiveEstimate: 0, overNesting: 0, overParameters: 0 };
  const t = policy.reviewTargets;
  for (const r of records) {
    const c = categories[r.category] ??= { files: 0, lines: 0, ok: 0, warning: 0, "over-cap": 0 };
    c.files++; c.lines += r.lines; c[r.sizeBand]++;
    for (const f of r.functions) {
      functions.total++; functions.overLength += Number(f.lines > t.functionWarning); functions.overCyclomatic += Number(f.cyclomatic > t.cyclomaticComplexity);
      functions.overCognitiveEstimate += Number(f.cognitiveEstimate > t.cognitiveComplexity); functions.overNesting += Number(f.maxNesting > t.nesting); functions.overParameters += Number(f.parameters > t.parameters);
    }
  }
  return { version: 1, commit: git(rootDir, ["rev-parse", "HEAD"]).trim(), dirty: !!dirty, thresholds: policy, summary: { files: records.length, skipped: skipped.length, astFiles: records.filter((r) => r.analysis === "ast").length, parseErrorFiles: records.filter((r) => r.parseErrors.length).length, unresolvedImports: records.reduce((n,r) => n+r.imports.filter((i)=>i.resolution==="unresolved").length,0), unknownDynamicImports: records.reduce((n,r)=>n+r.dynamicUnknown.length,0), numberedApplicationFiles: records.filter((r) => r.category === "application" && numberedModule.test(r.file)).length, applicationFilesOver300: (categories.application?.warning ?? 0) + (categories.application?.["over-cap"] ?? 0), applicationFilesOver500: categories.application?.["over-cap"] ?? 0, categories, functions, edges: graph.edges.length, cycles: graph.cycles.length, runtimeCycles: graph.runtimeCycles.length, candidates: backlog.length }, skipped, records, graph, backlog, history: historyReport(rootDir, byFile, historyLimit) };
}

function main() {
  const args = process.argv.slice(2);
  let output = "artifacts/architecture-census/report.json";
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--output" && args[i+1]) output = args[++i]; else throw new Error("Unknown argument: " + args[i]);
  }
  const report = census(root, readSourceLinePolicy());
  const dest = path.resolve(root, output);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, JSON.stringify(report, null, 2) + "\n");
  const summary = ["## Architecture census", "", "Commit: " + report.commit, "", "| Metric | Count |", "| --- | ---: |", ...Object.entries(report.summary).filter(([,v])=>typeof v==="number").map(([k,v])=>"| "+k+" | "+v+" |"), "", "Static candidates require review; cognitive complexity is an estimate, not Sonar equivalence. No remediation was attempted.", ""].join("\n");
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  const adoption = report.graph.sharedEngineAdoption;
  if (adoption.missingEngines.length || adoption.missingRequiredEdges.length) {
    console.error("Canonical shared-engine integration check failed", JSON.stringify(adoption, null, 2));
    process.exitCode = 1;
  }
  if (report.dirty || report.skipped.length || report.summary.parseErrorFiles) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
