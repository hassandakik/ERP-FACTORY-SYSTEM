// Compare debt per module, not aggregate totals that can hide regressions.
const limits = {
  lines: "functionWarning",
  cyclomatic: "cyclomaticComplexity",
  cognitiveEstimate: "cognitiveComplexity",
  maxNesting: "nesting",
  parameters: "parameters",
};

function debt(record, targets) {
  const result = {};
  for (const [metric, target] of Object.entries(limits)) {
    const excess = record.functions.map((fn) => Math.max(0, fn[metric] - targets[target]));
    result[metric + ":count"] = excess.filter(Boolean).length;
    result[metric + ":total"] = excess.reduce((sum, value) => sum + value, 0);
    result[metric + ":max"] = Math.max(0, ...excess);
  }
  return result;
}

function cycleEdges(report) {
  const groups = new Map();
  for (const [index, group] of report.graph.runtimeCycles.entries()) {
    for (const file of group) groups.set(file, index);
  }
  const result = new Set();
  for (const record of report.records) {
    if (!groups.has(record.file)) continue;
    for (const item of record.imports) {
      if (item.type !== "type" && groups.get(item.target) === groups.get(record.file)) {
        result.add(JSON.stringify([record.file, item.target]));
      }
    }
  }
  return result;
}

function layerEdges(report) {
  const result = new Set();
  for (const record of report.records.filter((row) => row.category === "application")) {
    for (const item of record.imports) {
      if (!item.target || item.type === "type") continue;
      const from = record.file;
      const to = item.target;
      if (
        (from.startsWith("client/src/") && to.startsWith("server/")) ||
        (from.startsWith("shared/") && /^(server|client)\//.test(to)) ||
        (from.startsWith("server/") && to.startsWith("client/src/"))
      ) {
        result.add(JSON.stringify([from, to]));
      }
    }
  }
  return result;
}

function duplicateDebt(report) {
  const result = new Map();
  for (const group of report.graph.duplicates.exact) {
    for (const member of group) {
      result.set(member.file, (result.get(member.file) ?? 0) + group.length - 1);
    }
  }
  return result;
}

const numbered = /(?:part|step|section)[_-]?\d+\.[cm]?[jt]sx?$/i;

export function compareArchitecture(before, after, targets) {
  const findings = [];
  const previous = new Map(before.records.filter((r) => r.category === "application").map((r) => [r.file, r]));
  const changed = (file, metric, oldValue, newValue) => {
    if (newValue > oldValue) findings.push({ file, metric, before: oldValue, after: newValue });
  };
  for (const row of after.records.filter((r) => r.category === "application")) {
    const old = previous.get(row.file);
    const oldDebt = debt(old ?? { functions: [] }, targets);
    for (const [metric, value] of Object.entries(debt(row, targets))) {
      changed(row.file, metric, oldDebt[metric], value);
    }
    if (!old && numbered.test(row.file)) changed(row.file, "numbered-filename", 0, 1);
  }
  for (const [metric, collect] of [["runtime-cycle-edge", cycleEdges], ["cross-layer-runtime-edge", layerEdges]]) {
    const old = collect(before);
    for (const edge of collect(after)) {
      if (!old.has(edge)) {
        const [file, target] = JSON.parse(edge);
        findings.push({ file, target, metric, before: 0, after: 1 });
      }
    }
  }
  const oldDuplicates = duplicateDebt(before);
  for (const [file, value] of duplicateDebt(after)) {
    changed(file, "exact-clone-pair-debt", oldDuplicates.get(file) ?? 0, value);
  }
  return findings.sort((a, b) => a.file.localeCompare(b.file) || a.metric.localeCompare(b.metric));
}
