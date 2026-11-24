// Architectural debt no-growth comparison between two census reports.
//
// Debt is compared per module, not as aggregate totals that can hide a
// regression behind an unrelated improvement. Code that merely moves (a file
// rename, a function moved to a sibling module, a Prettier reflow) keeps the
// debt it already had: functions are identified by their identifier-normalized
// body hash (`shape`), and file paths are mapped through git's rename list.
// Debt can therefore neither grow in place nor be laundered by moving a
// function, changing it, and calling the result new.
import { numberedModule } from "./architecture-ranking.mjs";

const limits = {
  lines: "functionWarning",
  cyclomatic: "cyclomaticComplexity",
  cognitiveEstimate: "cognitiveComplexity",
  maxNesting: "nesting",
  parameters: "parameters",
};

function debt(functions, targets) {
  const result = {};
  for (const [metric, target] of Object.entries(limits)) {
    const excess = functions.map((fn) => Math.max(0, fn[metric] - targets[target]));
    result[metric + ":count"] = excess.filter(Boolean).length;
    result[metric + ":total"] = excess.reduce((sum, value) => sum + value, 0);
    result[metric + ":max"] = Math.max(0, ...excess);
  }
  return result;
}

const applicationRows = (report) => report.records.filter((r) => r.category === "application");

function shapes(report) {
  const result = new Set();
  for (const row of applicationRows(report)) for (const fn of row.functions) if (fn.shape) result.add(fn.shape);
  return result;
}

// Map a before-path to its after-path so edge sets compare like for like.
const renamed = (renames, file) => renames.get(file) ?? file;

function cycleEdges(report, rename = (file) => file) {
  const groups = new Map();
  for (const [index, group] of report.graph.runtimeCycles.entries()) {
    for (const file of group) groups.set(file, index);
  }
  const result = new Set();
  for (const record of report.records) {
    if (!groups.has(record.file)) continue;
    for (const item of record.imports) {
      if (item.type !== "type" && groups.get(item.target) === groups.get(record.file)) {
        result.add(JSON.stringify([rename(record.file), rename(item.target)]));
      }
    }
  }
  return result;
}

function layerEdges(report, rename = (file) => file) {
  const result = new Set();
  for (const record of applicationRows(report)) {
    for (const item of record.imports) {
      if (!item.target || item.type === "type") continue;
      const from = record.file;
      const to = item.target;
      if (
        (from.startsWith("client/src/") && to.startsWith("server/")) ||
        (from.startsWith("shared/") && /^(server|client)\//.test(to)) ||
        (from.startsWith("server/") && to.startsWith("client/src/"))
      ) {
        result.add(JSON.stringify([rename(from), rename(to)]));
      }
    }
  }
  return result;
}

// Exact clone groups are keyed by their body hash, so moving one member of a
// pre-existing clone group is not new duplication; a group gaining members is.
function cloneGroups(report) {
  const result = new Map();
  for (const [index, group] of report.graph.duplicates.exact.entries()) {
    result.set(group[0]?.exact ?? "group:" + index, group);
  }
  return result;
}

/**
 * @param before census report at the merge base
 * @param after census report at HEAD
 * @param targets policy.reviewTargets
 * @param options.renames Map<beforePath, afterPath> from `git diff -M`
 */
export function compareArchitecture(before, after, targets, { renames = new Map() } = {}) {
  const findings = [];
  const previous = new Map(applicationRows(before).map((r) => [renamed(renames, r.file), r]));
  const beforeShapes = shapes(before);
  const afterShapes = shapes(after);
  const changed = (file, metric, oldValue, newValue) => {
    if (newValue > oldValue) findings.push({ file, metric, before: oldValue, after: newValue });
  };
  for (const row of applicationRows(after)) {
    const old = previous.get(row.file);
    // Unchanged functions (by body shape) carry their debt wherever they live.
    // The remaining functions are compared with the old module's functions
    // that did not survive unchanged anywhere, i.e. the ones edited in place.
    const fresh = row.functions.filter((fn) => !fn.shape || !beforeShapes.has(fn.shape));
    const replaced = (old?.functions ?? []).filter((fn) => !fn.shape || !afterShapes.has(fn.shape));
    const oldDebt = debt(replaced, targets);
    for (const [metric, value] of Object.entries(debt(fresh, targets))) {
      changed(row.file, metric, oldDebt[metric], value);
    }
    if (!old && numberedModule.test(row.file)) changed(row.file, "numbered-filename", 0, 1);
  }
  const rename = (file) => renamed(renames, file);
  for (const [metric, collect] of [["runtime-cycle-edge", cycleEdges], ["cross-layer-runtime-edge", layerEdges]]) {
    const old = collect(before, rename);
    for (const edge of collect(after)) {
      if (!old.has(edge)) {
        const [file, target] = JSON.parse(edge);
        findings.push({ file, target, metric, before: 0, after: 1 });
      }
    }
  }
  const oldClones = cloneGroups(before);
  for (const [key, group] of cloneGroups(after)) {
    const growth = group.length - (oldClones.get(key)?.length ?? 1);
    if (growth <= 0) continue;
    for (const member of group) changed(member.file, "exact-clone-pair-debt", 0, growth);
  }
  return findings.sort((a, b) => a.file.localeCompare(b.file) || a.metric.localeCompare(b.metric));
}

// Reviewed exceptions: config/architecture-exceptions.json. Each entry names one
// exact file and one exact metric, with a justification, an owner, the
// reviewer who approved it and an expiry no more than 180 days out. Globs,
// wildcards and expired entries are rejected rather than ignored.
const MAX_EXCEPTION_DAYS = 180;
const requiredFields = ["file", "metric", "justification", "owner", "reviewedBy", "expires"];

export function validateExceptions(config, today = new Date()) {
  const errors = [];
  const entries = Array.isArray(config?.exceptions) ? config.exceptions : null;
  if (!entries) return { errors: ["exceptions must be an array"], exceptions: [] };
  const seen = new Set();
  for (const [index, entry] of entries.entries()) {
    const where = "exceptions[" + index + "]";
    for (const field of requiredFields) {
      if (typeof entry?.[field] !== "string" || !entry[field].trim()) errors.push(where + "." + field + " is required");
    }
    if (/[*?[\]{}]/.test(entry?.file ?? "") || /[*?]/.test(entry?.metric ?? "")) errors.push(where + " must name an exact file and metric, not a pattern");
    if ((entry?.justification ?? "").trim().length < 40) errors.push(where + ".justification must explain the technical reason");
    if (entry?.owner && entry.owner === entry.reviewedBy) errors.push(where + " must be reviewed by someone other than its owner");
    const expires = new Date(entry?.expires + "T00:00:00Z");
    if (Number.isNaN(expires.getTime())) errors.push(where + ".expires must be YYYY-MM-DD");
    else if (expires < today) errors.push(where + " expired on " + entry.expires + "; reassess or remove it");
    else if ((expires - today) / 86400000 > MAX_EXCEPTION_DAYS) errors.push(where + ".expires is more than " + MAX_EXCEPTION_DAYS + " days out");
    const key = entry?.file + "\0" + entry?.metric;
    if (seen.has(key)) errors.push(where + " duplicates another exception");
    seen.add(key);
  }
  return { errors, exceptions: entries };
}

export function applyExceptions(findings, exceptions) {
  const allowed = new Set(exceptions.map((e) => e.file + "\0" + e.metric));
  const used = new Set();
  const remaining = findings.filter((finding) => {
    const key = finding.file + "\0" + finding.metric;
    if (!allowed.has(key)) return true;
    used.add(key);
    return false;
  });
  const unused = exceptions.filter((e) => !used.has(e.file + "\0" + e.metric));
  return { remaining, unused };
}
