import { findCycles } from "./architecture-metrics.mjs";
import { buildSharedEngineAdoption } from "./shared-engine-adoption.mjs";

// Mechanical split names (`FooPart2.ts`, `handleXStep3.ts`, `BarSection1.tsx`)
// say nothing about responsibility. Shared by the census and the ratchet.
export const numberedModule = /(?:part|step|section|helper)[_-]?\d+\.[cm]?[jt]sx?$/i;

// Remediation phase that owns each census signal (docs/architecture/README.md).
const signalPhase = {
  "over-cap": "god-file", "large-file": "god-file", "large-class": "god-file",
  "large-function": "god-function", cyclomatic: "god-function", "cognitive-estimate": "god-function", nesting: "god-function", parameters: "god-function",
  "fan-out": "dependencies", "fan-in": "dependencies",
  "naming-review": "naming", "facade-review": "simplification",
};
const phaseNumber = { "god-file": 0, "god-function": 6, dependencies: 7, naming: 8, simplification: 9 };

export function domainOf(file) {
  const parts = file.split("/");
  if (parts[0] === "client" && parts[1] === "src") return parts.slice(0, parts[2] === "pages" ? 4 : 3).join("/");
  return parts.slice(0, parts[0] === "server" && ["routes", "services", "storage"].includes(parts[1]) ? 3 : 2).join("/");
}

export function riskOf(file) {
  if (/account|ledger|voucher|journal|payment|valuation|profit|costing|fx|payroll|intercompany|stock|inventory|offload|dispatch/i.test(file)) return "financial-or-inventory-review";
  if (/auth|permission|tenant|company.scope|access.control/i.test(file)) return "security-review";
  return "standard-review";
}

export function rankFiles(records, policy) {
  const targets = policy.reviewTargets;
  return records.filter((r) => r.category === "application").map((r) => {
    const signals = [];
    const add = (condition, name, weight) => { if (condition) signals.push({ name, weight }); };
    add(r.lines > policy.hardCapAbove, "over-cap", 10);
    add(r.lines > policy.warningAbove, "large-file", 2);
    add(r.functions.some((f) => f.lines > targets.functionWarning), "large-function", 5);
    add(r.functions.some((f) => f.cyclomatic > targets.cyclomaticComplexity), "cyclomatic", 4);
    add(r.functions.some((f) => f.cognitiveEstimate > targets.cognitiveComplexity), "cognitive-estimate", 4);
    add(r.functions.some((f) => f.maxNesting > targets.nesting), "nesting", 2);
    add(r.functions.some((f) => f.parameters > targets.parameters), "parameters", 1);
    add(r.outgoing.length > 20, "fan-out", 3);
    add(r.incoming > 30, "fan-in", 2);
    add(r.classes.some((c) => c.members > 20), "large-class", 3);
    add(numberedModule.test(r.file) || /(?:legacy|v[2-9])\.[^.]+$/i.test(r.file), "naming-review", 1);
    add(r.lines <= 30 && r.imports.some((i) => i.type === "static") && !r.functions.length, "facade-review", 1);
    const godFilePhase = r.file.startsWith("client/") ? 5 : 4;
    const phases = [...new Set(signals.map((s) => phaseNumber[signalPhase[s.name]] || godFilePhase))].sort((a, b) => a - b);
    return { file: r.file, domain: domainOf(r.file), risk: riskOf(r.file), signals, phases, score: signals.reduce((n, s) => n + s.weight, 0) };
  }).filter((r) => r.score > 0).sort((a, b) => b.score - a.score || a.file.localeCompare(b.file));
}

// Clone matches are investigation leads, not proof of equivalent business rules.
export function rankSharedEngineCandidates(duplicates) {
  const seen = new Set(), candidates = [];
  for (const [kind, groups] of [["exact", duplicates.exact], ["identifier-normalized", duplicates.identifierNormalized]]) {
    for (const group of groups) {
      const locations = group.map(({ file, name, line }) => ({ file, name, line }))
        .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
      const files = [...new Set(locations.map((item) => item.file))];
      if (files.length < 2) continue;
      const key = JSON.stringify(locations.map(({ file, line }) => [file, line]));
      if (seen.has(key)) continue;
      seen.add(key);
      const domains = [...new Set(files.map(domainOf))].sort();
      const risks = [...new Set(files.map(riskOf))].sort();
      const priority = risks.includes("financial-or-inventory-review") ? 2 : risks.includes("security-review") ? 1 : 0;
      candidates.push({ kind, priority, risks, domains, crossDomain: domains.length > 1, locations });
    }
  }
  return candidates.sort((a, b) => b.priority - a.priority ||
    Number(b.kind === "exact") - Number(a.kind === "exact") ||
    Number(b.crossDomain) - Number(a.crossDomain) ||
    b.locations.length - a.locations.length ||
    a.locations[0].file.localeCompare(b.locations[0].file) ||
    a.locations[0].line - b.locations[0].line);
}

export function graphReport(records) {
  const nodes = records.map((r) => r.file);
  const all = [], runtime = [];
  const byFile = new Map(records.map((r) => [r.file, r]));
  const modules = new Map();
  for (const r of records) {
    r.incoming = 0;
    r.outgoing = [...new Set(r.imports.map((i) => i.target).filter(Boolean))].sort();
  }
  for (const r of records) {
    for (const target of r.outgoing) { all.push([r.file, target]); byFile.get(target).incoming++; }
    for (const target of new Set(r.imports.filter((i) => i.type !== "type").map((i) => i.target).filter(Boolean))) runtime.push([r.file, target]);
    const domain = domainOf(r.file);
    const m = modules.get(domain) ?? { domain, files: 0, lines: 0, functions: 0, externalDomains: new Set(), internalEdges: 0, crossEdges: 0 };
    m.files++; m.lines += r.lines; m.functions += r.functions.length;
    for (const target of r.outgoing) {
      const other = domainOf(target);
      if (other === domain) m.internalEdges++; else { m.crossEdges++; m.externalDomains.add(other); }
    }
    modules.set(domain, m);
  }
  const clones = { exact: new Map(), shape: new Map() };
  for (const r of records.filter((r) => r.category === "application")) {
    for (const c of r.cloneCandidates) for (const k of ["exact", "shape"]) {
      const group = clones[k].get(c[k]) ?? [];
      group.push({ file: r.file, name: c.name, line: c.line, [k]: c[k] }); clones[k].set(c[k], group);
    }
  }
  const groups = (map) => [...map.values()].filter((g) => g.length > 1).sort((a, b) => b.length - a.length);
  const duplicates = { exact: groups(clones.exact), identifierNormalized: groups(clones.shape) };
  return { edges: all, cycles: findCycles(nodes, all), runtimeCycles: findCycles(nodes, runtime), modules: [...modules.values()].map((m) => ({ ...m, externalDomains: [...m.externalDomains].sort() })).sort((a,b) => b.crossEdges - a.crossEdges || a.domain.localeCompare(b.domain)), duplicates, sharedEngineCandidates: rankSharedEngineCandidates(duplicates), sharedEngineAdoption: buildSharedEngineAdoption(records) };
}
