#!/usr/bin/env node
/**
 * audit-shared-helpers.mjs
 *
 * Blocks new copies of code that already has one shared home. The rules are in
 * scripts/lib/shared-helper-rules.mjs and explained in
 * docs/engineering/shared-helpers.md.
 *
 * It compares the working tree with the merge base of --compare-ref:
 *
 *   - Code already on the base is left alone, and moving, splitting or renaming
 *     a file keeps its existing code. There is no stored baseline to raise.
 *   - A line that matches a rule and is not on the base fails. That includes an
 *     existing line someone rewrites without moving it to the shared helper.
 *   - For a cleanOnTouch rule, a changed file must have no match left at all.
 *
 * Usage:
 *   node scripts/audit-shared-helpers.mjs --compare-ref <commit or ref>
 *   node scripts/audit-shared-helpers.mjs --list    # what is left to convert, per rule
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { SHARED_HELPER_EXCEPTIONS, SHARED_HELPER_RULES } from "./lib/shared-helper-rules.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE_FILE = /\.(?:ts|tsx|mts)$/;
const TEST_FILE = /\.(?:test|spec)\.(?:ts|tsx|mts)$|\/__tests__\/|\.d\.mts$/;

/** Blanks comments but keeps every newline, so match positions still give the right line. */
export function blankComments(source) {
  // Strings and templates are matched first so "https://..." is not read as a comment.
  return source.replace(
    /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
    (token) => (token.startsWith("/*") || token.startsWith("//") ? token.replace(/[^\n]/g, " ") : token)
  );
}

export function ruleApplies(rule, file) {
  return (
    SOURCE_FILE.test(file) &&
    !TEST_FILE.test(file) &&
    rule.roots.some((root) => file.startsWith(`${root}/`)) &&
    !rule.homes.includes(file) &&
    !(rule.ignore ?? []).includes(file)
  );
}

/** Every match of `rule` in `source`: its line number and the whitespace-normalised line(s) it is on. */
export function findMatches(rule, source) {
  const code = blankComments(source);
  const matches = [...code.matchAll(rule.pattern)].filter(
    (match) => !rule.names || rule.names.test(match[1] ?? match[2])
  );
  return matches.map((match) => {
    const start = code.lastIndexOf("\n", match.index) + 1;
    const matchEnd = match.index + match[0].length;
    const newline = code.indexOf("\n", matchEnd);
    const text = code.slice(start, newline < 0 ? undefined : newline).replace(/\s+/g, " ").trim();
    return { line: code.slice(0, match.index).split("\n").length, text: text.replace(/^export (?:default )?/, "") };
  });
}

/**
 * @param changes { oldFile, file, before, after } per changed file; `before` or
 *   `after` is null when the file was added or deleted.
 * @returns findings { rule, file, line, text, reason: "new" | "touched" }
 */
export function auditChanges(changes, rules = SHARED_HELPER_RULES, exceptions = SHARED_HELPER_EXCEPTIONS) {
  const findings = [];
  for (const rule of rules) {
    // Matches available on the base across the whole change, so moved code is not "new".
    const existing = new Map();
    for (const { oldFile, before } of changes) {
      if (before === null || !ruleApplies(rule, oldFile)) continue;
      for (const { text } of findMatches(rule, before)) existing.set(text, (existing.get(text) ?? 0) + 1);
    }
    for (const { file, before, after } of changes) {
      if (after === null || !ruleApplies(rule, file)) continue;
      const excepted = exceptions.some((entry) => entry.rule === rule.id && entry.file === file);
      for (const { line, text } of findMatches(rule, after)) {
        const left = existing.get(text) ?? 0;
        if (left > 0) existing.set(text, left - 1);
        const touched = rule.cleanOnTouch && before !== null && before !== after;
        if (excepted || (left > 0 && !touched)) continue;
        findings.push({ rule: rule.id, file, line, text, reason: left > 0 ? "touched" : "new" });
      }
    }
  }
  return findings;
}

/** Problems with the exception list itself; an expired entry stops counting as reviewed. */
export function exceptionErrors(exceptions, today, rules = SHARED_HELPER_RULES) {
  return exceptions.flatMap((entry) => {
    const name = `${entry.rule} ${entry.file}`;
    const errors = [];
    if (!rules.some((rule) => rule.id === entry.rule)) errors.push(`${name}: unknown rule`);
    if (!entry.file || /[*?]/.test(entry.file)) errors.push(`${name}: name exactly one file`);
    if (!entry.reason || !entry.owner) errors.push(`${name}: reason and owner are required`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.expires ?? "")) errors.push(`${name}: expires must be YYYY-MM-DD`);
    else if (entry.expires < today) errors.push(`${name}: expired on ${entry.expires}`);
    return errors;
  });
}

function git(args, input) {
  const result = spawnSync("git", args, { cwd: projectRoot, input, maxBuffer: 1024 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`git ${args[0]} failed: ${result.stderr}`);
  return result.stdout;
}

/** Contents of `files` at `commit`, read with one git process. */
function readAtCommit(commit, files) {
  const contents = new Map();
  if (files.length === 0) return contents;
  const output = git(["cat-file", "--batch"], files.map((file) => `${commit}:${file}\n`).join(""));
  let offset = 0;
  for (const file of files) {
    const headerEnd = output.indexOf(10, offset);
    const header = output.toString("utf8", offset, headerEnd);
    const size = Number(/ blob (\d+)$/.exec(header)?.[1]);
    if (!Number.isInteger(size)) throw new Error(`Cannot read ${file} at ${commit}: ${header}`);
    contents.set(file, output.toString("utf8", headerEnd + 1, headerEnd + 1 + size));
    offset = headerEnd + 1 + size + 1;
  }
  return contents;
}

function changesSince(ref) {
  const base = git(["merge-base", "HEAD", ref]).toString().trim();
  const raw = git(["diff", "--name-status", "-z", "-l0", "-M50%", base]).toString().split("\0");
  const entries = [];
  for (let index = 0; index < raw.length; ) {
    const status = raw[index++];
    if (!status) continue;
    const first = raw[index++];
    if (/^[RC]/.test(status)) entries.push({ oldFile: status[0] === "R" ? first : null, file: raw[index++] });
    else entries.push({ oldFile: status === "A" ? null : first, file: status === "D" ? null : first });
  }
  for (const file of git(["ls-files", "--others", "--exclude-standard", "-z"]).toString().split("\0")) {
    if (file) entries.push({ oldFile: null, file });
  }
  const relevant = entries.filter((entry) => SOURCE_FILE.test(entry.file ?? entry.oldFile));
  const before = readAtCommit(base, relevant.flatMap((entry) => (entry.oldFile ? [entry.oldFile] : [])));
  return relevant.map(({ oldFile, file }) => ({
    oldFile,
    file,
    before: oldFile ? before.get(oldFile) : null,
    after: file ? fs.readFileSync(path.join(projectRoot, file), "utf8") : null,
  }));
}

function list() {
  const files = git(["ls-files", "-z", "client/src", "server", "shared"]).toString().split("\0").filter(Boolean);
  const sources = new Map();
  for (const rule of SHARED_HELPER_RULES) {
    let matches = 0;
    let withMatches = 0;
    for (const file of files) {
      if (!ruleApplies(rule, file)) continue;
      if (!sources.has(file)) sources.set(file, fs.readFileSync(path.join(projectRoot, file), "utf8"));
      const count = findMatches(rule, sources.get(file)).length;
      matches += count;
      if (count > 0) withMatches += 1;
    }
    console.log(`${rule.id.padEnd(22)} ${String(matches).padStart(5)} in ${withMatches} files`);
  }
}

function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === "--list") return list();
  if (args.length !== 2 || args[0] !== "--compare-ref" || !args[1] || args[1].startsWith("-")) {
    throw new Error("Usage: node scripts/audit-shared-helpers.mjs --compare-ref <commit or ref> | --list");
  }
  const badExceptions = exceptionErrors(SHARED_HELPER_EXCEPTIONS, new Date().toISOString().slice(0, 10));
  const changes = changesSince(args[1]);
  const findings = auditChanges(changes);
  for (const error of badExceptions) console.error(`Invalid exception: ${error}`);
  for (const rule of SHARED_HELPER_RULES) {
    const own = findings.filter((finding) => finding.rule === rule.id);
    if (own.length === 0) continue;
    console.error(`\n[${rule.id}] Use ${rule.use}`);
    for (const { file, line, text, reason } of own) {
      const why = reason === "touched" ? "  (this file changed, so convert it too)" : "";
      console.error(`  ${file}:${line}  ${text.slice(0, 140)}${why}`);
    }
  }
  if (findings.length > 0 || badExceptions.length > 0) {
    console.error(`\n${findings.length} shared-helper finding(s). See docs/engineering/shared-helpers.md.`);
    process.exitCode = 1;
    return;
  }
  console.log(`Shared helpers: ${changes.length} changed source file(s), no new copies.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
