#!/usr/bin/env node
// Job-level replacement for workflow-level `on.<event>.paths` filters.
//
// Consolidated workflows hold jobs that used to live in separate files, each
// with its own `paths:` list. GitHub only supports path filters per workflow,
// so the `paths` job of a consolidated workflow runs this script and each job
// gates itself on the output named after its filter.
//
// Safety contract: this script FAILS OPEN. Whenever the changed-file list
// cannot be determined exactly (API error, empty response, unknown event, new
// branch, diff at the API size cap), every filter is reported as matched, so a
// job can run more often than before but never less often.
//
// Filter definitions come from PATH_FILTERS, one block per filter:
//   [filter-name]
//   client/**
//   server/edge/phase8*.mjs
//
// Pattern syntax matches GitHub's filter cheat sheet for the subset used in
// this repository: `**` matches any characters including `/`, `*` matches any
// characters except `/`. Patterns using `?`, `+`, `[`, `]` or `!` are refused,
// so an unsupported pattern can never silently narrow a filter.

import fs from "node:fs";
import { fileURLToPath } from "node:url";

const SELF = "scripts/ci-path-filter.mjs";
// GitHub's compare API returns at most 300 files; at that size the list may be
// truncated, so treat it as "everything changed".
const COMPARE_FILE_CAP = 300;
// The pull request files API returns at most 3000 files.
const PULL_FILE_CAP = 3000;

const LITERAL = 0;
const STAR = 1; // any characters except "/"
const GLOBSTAR = 2; // any characters, including "/"
const GLOBSTAR_DIR = 3; // "**/": zero or more whole directories

/**
 * Compile a path-filter pattern into a matcher. No RegExp is built from the
 * pattern: matching is a memoized walk over (pattern token, path offset), so
 * it runs in O(tokens x path length) and cannot backtrack catastrophically.
 * @returns {{ pattern: string, test: (path: string) => boolean }}
 */
export function compileGlob(pattern) {
  if (typeof pattern !== "string" || pattern.trim() === "") throw new Error("Empty path pattern");
  if (/[?+[\]!]/.test(pattern)) throw new Error(`Unsupported path pattern syntax: ${pattern}`);
  const tokens = [];
  for (let index = 0; index < pattern.length; index += 1) {
    if (pattern[index] !== "*") {
      tokens.push({ kind: LITERAL, char: pattern[index] });
    } else if (pattern[index + 1] !== "*") {
      tokens.push({ kind: STAR });
    } else if (pattern[index + 2] === "/") {
      tokens.push({ kind: GLOBSTAR_DIR });
      index += 2;
    } else {
      tokens.push({ kind: GLOBSTAR });
      index += 1;
    }
  }

  function test(path) {
    const memo = new Map();
    const match = (t, p) => {
      if (t === tokens.length) return p === path.length;
      const key = t * (path.length + 1) + p;
      if (memo.has(key)) return memo.get(key);
      const token = tokens[t];
      let result = false;
      if (token.kind === LITERAL) {
        result = p < path.length && path[p] === token.char && match(t + 1, p + 1);
      } else if (token.kind === STAR) {
        // Consume zero or more non-"/" characters.
        for (let end = p; ; end += 1) {
          if (match(t + 1, end)) { result = true; break; }
          if (end >= path.length || path[end] === "/") break;
        }
      } else if (token.kind === GLOBSTAR) {
        for (let end = p; end <= path.length; end += 1) {
          if (match(t + 1, end)) { result = true; break; }
        }
      } else {
        // Zero directories, or any prefix ending just after a "/".
        result = match(t + 1, p);
        for (let end = p; !result && end < path.length; end += 1) {
          if (path[end] === "/" && match(t + 1, end + 1)) result = true;
        }
      }
      memo.set(key, result);
      return result;
    };
    return typeof path === "string" && match(0, 0);
  }

  return { pattern, test };
}

export function parseFilters(text) {
  const filters = new Map();
  let current = null;
  for (const rawLine of String(text ?? "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const header = line.match(/^\[([a-z0-9][a-z0-9_-]*)\]$/);
    if (header) {
      current = header[1];
      if (filters.has(current)) throw new Error(`Duplicate path filter: ${current}`);
      filters.set(current, []);
      continue;
    }
    if (!current) throw new Error(`Pattern outside a [filter] block: ${line}`);
    const unquoted = line.replace(/^(['"])(.*)\1$/, "$2");
    filters.get(current).push(compileGlob(unquoted));
  }
  if (filters.size === 0) throw new Error("PATH_FILTERS defines no filters");
  for (const [name, patterns] of filters) {
    if (patterns.length === 0) throw new Error(`Path filter ${name} has no patterns`);
  }
  return filters;
}

/**
 * @param {Map<string, {test: (path: string) => boolean}[]>} filters
 * @param {string[] | null} changedFiles null or empty means "unknown": every filter matches.
 */
export function evaluate(filters, changedFiles) {
  const result = {};
  const unknown = !Array.isArray(changedFiles) || changedFiles.length === 0 || changedFiles.includes(SELF);
  for (const [name, patterns] of filters) {
    result[name] = unknown || changedFiles.some((file) => patterns.some((matcher) => matcher.test(file)));
  }
  return result;
}

async function api(url, token) {
  const response = await fetch(url, {
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token}`,
      "x-github-api-version": "2022-11-28",
    },
  });
  if (!response.ok) throw new Error(`GitHub API ${response.status} for ${url}`);
  return response.json();
}

function fileNames(entries) {
  // One malformed record makes the entire diff unreliable; never drop it.
  if (!Array.isArray(entries)) return null;
  const names = [];
  for (const entry of entries) {
    if (typeof entry?.filename !== "string" || !entry.filename.trim()) return null;
    const previous = entry.previous_filename;
    if (entry.status === "renamed" || previous !== undefined) {
      if (typeof previous !== "string" || !previous.trim()) return null;
    }
    names.push(entry.filename);
    // A rename touches both paths; GitHub's own filters consider either.
    if (previous !== undefined) names.push(previous);
  }
  return names;
}

function declaredPullFileCount(env) {
  // The standard event payload supplies this in Actions. An explicit value
  // also supports callers and fixtures without an event file.
  let value = env.PR_CHANGED_FILES;
  if (value === undefined || value === "") {
    if (!env.GITHUB_EVENT_PATH) return null;
    const event = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, "utf8"));
    value = event.pull_request?.changed_files;
  }
  if (value === undefined) return null;
  const count = /^\d+$/.test(String(value)) ? Number(value) : NaN;
  if (!Number.isSafeInteger(count) || count < 0) throw new Error("invalid declared pull-request changed_files count");
  return count;
}

export async function changedFilesForEvent(env) {
  const apiUrl = env.GITHUB_API_URL || "https://api.github.com";
  const repo = env.GITHUB_REPOSITORY;
  const token = env.GH_TOKEN;
  const eventName = env.GITHUB_EVENT_NAME;
  if (!repo || !token) return { files: null, reason: "missing repository or token" };

  if (eventName === "pull_request") {
    const number = env.PR_NUMBER;
    if (!/^\d+$/.test(String(number ?? ""))) return { files: null, reason: "missing pull request number" };
    let expectedCount;
    try {
      expectedCount = declaredPullFileCount(env);
    } catch (error) {
      return { files: null, reason: `unusable pull-request file-count metadata: ${error.message}` };
    }
    const files = [];
    let entryCount = 0;
    for (let page = 1; page <= PULL_FILE_CAP / 100; page += 1) {
      const batch = await api(`${apiUrl}/repos/${repo}/pulls/${number}/files?per_page=100&page=${page}`, token);
      const names = fileNames(batch);
      if (names === null) return { files: null, reason: "malformed pull-request file records" };
      files.push(...names);
      // Count API entries, not expanded old/new paths for renamed files.
      entryCount += batch.length;
      if (batch.length < 100) {
        if (expectedCount !== null && entryCount !== expectedCount) {
          return { files: null, reason: `pull-request file-count mismatch: expected ${expectedCount}, received ${entryCount}` };
        }
        return { files, reason: "pull request files" };
      }
    }
    return { files: null, reason: `pull request reached the ${PULL_FILE_CAP}-file API cap` };
  }

  if (eventName === "push") {
    const before = String(env.PUSH_BEFORE ?? "");
    const after = String(env.PUSH_AFTER ?? "");
    if (!/^[0-9a-f]{40}$/.test(before) || /^0+$/.test(before) || !/^[0-9a-f]{40}$/.test(after)) {
      return { files: null, reason: "push without a comparable before/after pair (new ref or tag)" };
    }
    const comparison = await api(`${apiUrl}/repos/${repo}/compare/${before}...${after}`, token);
    const entries = comparison.files ?? [];
    if (entries.length >= COMPARE_FILE_CAP) return { files: null, reason: "compare reached the file cap" };
    const files = fileNames(entries);
    return { files, reason: files === null ? "malformed push compare file records" : "push compare" };
  }

  return { files: null, reason: `event ${eventName} has no path filter` };
}

async function main() {
  const filters = parseFilters(process.env.PATH_FILTERS);
  let changed = null;
  let reason;
  try {
    ({ files: changed, reason } = await changedFilesForEvent(process.env));
  } catch (error) {
    changed = null;
    reason = `failed open after error: ${error instanceof Error ? error.message : String(error)}`;
    console.log(`::warning title=Path filter failed open::${reason}`);
  }
  const result = evaluate(filters, changed);
  console.log(`Changed-file source: ${reason}`);
  if (Array.isArray(changed) && changed.length > 0) {
    console.log(`Changed files (${changed.length}):\n${changed.map((f) => ` - ${f}`).join("\n")}`);
  } else {
    console.log("Changed files unknown or empty: every filter reports a match.");
  }
  const lines = Object.entries(result).map(([name, matched]) => `${name}=${matched ? "true" : "false"}`);
  for (const line of lines) console.log(line);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join("\n")}\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  main().catch((error) => {
    // Only a malformed PATH_FILTERS definition reaches here: that is a workflow
    // authoring error and must fail loudly rather than run nothing.
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
