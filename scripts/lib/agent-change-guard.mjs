import { classifySourceFile, countPhysicalLines } from "../audit-file-lines.mjs";
import { measureSource } from "./architecture-metrics.mjs";
import { applyExceptions, compareArchitecture } from "./architecture-ratchet.mjs";

const isApplication = (file, policy) => Boolean(file && classifySourceFile(file, policy) === "application");
const astFile = /\.(?:[cm]?[jt]s|[jt]sx)$/i;

function row(file, text) {
  const measured = astFile.test(file)
    ? measureSource(file, text)
    : { functions: [], imports: [], parseErrors: [] };
  return { file, category: "application", lines: countPhysicalLines(text), ...measured };
}

// Deliberately only checks changed functions. Whole-repository dependencies,
// clone groups and cycles remain the existing full architecture ratchet's job.
function report(records) {
  return { records, graph: { runtimeCycles: [], duplicates: { exact: [] } } };
}

export function inspectAgentChanges(changes, policy, exceptions = []) {
  const before = [], after = [], findings = [], renames = new Map();
  for (const { from, to, before: oldText, after: newText } of changes) {
    const oldRow = oldText !== null && isApplication(from, policy) ? row(from, oldText) : null;
    const newRow = newText !== null && isApplication(to, policy) ? row(to, newText) : null;
    if (oldRow) before.push(oldRow);
    if (!newRow) continue;
    after.push(newRow);
    if (oldRow && from !== to) renames.set(from, to);

    const oldLines = oldRow?.lines ?? 0;
    const budget = Math.max(policy.warningAbove, oldLines);
    if (newRow.lines > budget) {
      findings.push({ file: to, metric: "physical-lines", before: oldLines, after: newRow.lines, budget });
    }
    if (newRow.parseErrors.length) {
      findings.push({ file: to, metric: "syntax", before: 0, after: newRow.parseErrors.length });
    }
  }
  const debt = compareArchitecture(report(before), report(after), policy.reviewTargets, { renames });
  return [...findings, ...applyExceptions(debt, exceptions).remaining];
}
