import { findCycles } from "./architecture-metrics.mjs";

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
    add(/(?:part[_-]?\d+|legacy|v[2-9])\.[^.]+$/i.test(r.file), "naming-review", 1);
    add(r.lines <= 30 && r.imports.some((i) => i.type === "static") && !r.functions.length, "facade-review", 1);
    return { file: r.file, risk: riskOf(r.file), signals, score: signals.reduce((n, s) => n + s.weight, 0) };
  }).filter((r) => r.score > 0).sort((a, b) => b.score - a.score || a.file.localeCompare(b.file));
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
      group.push({ file: r.file, name: c.name, line: c.line }); clones[k].set(c[k], group);
    }
  }
  const groups = (map) => [...map.values()].filter((g) => g.length > 1).sort((a, b) => b.length - a.length);
  return { edges: all, cycles: findCycles(nodes, all), runtimeCycles: findCycles(nodes, runtime), modules: [...modules.values()].map((m) => ({ ...m, externalDomains: [...m.externalDomains].sort() })).sort((a,b) => b.crossEdges - a.crossEdges || a.domain.localeCompare(b.domain)), duplicates: { exact: groups(clones.exact), identifierNormalized: groups(clones.shape) } };
}
