/**
 * Module-specifier scanning and resolution shared by the feature-folder move
 * codemod (system audit 2026-12-09 item 4.3).
 *
 * Resolution follows the repo's bundler settings: `@/` -> client/src,
 * `@shared/` -> shared, relative specifiers, extensionless specifiers, `.js`
 * specifiers that point at `.ts` sources and directory (index) imports. Only
 * git-tracked files are considered, so the graph is deterministic.
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import fs from "node:fs";

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..", "..");
const posix = path.posix;

export const CODE_FILE = /\.(?:[cm]?[jt]sx?)$/;
/** Files whose specifiers are scanned and rewritten: code plus CSS (relative @import and url() targets). */
export const SCANNED_FILE = /\.(?:[cm]?[jt]sx?|css)$/;
export const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const RESOLVE_EXTS = [".ts", ".tsx", ".d.ts", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".json"];
const JS_TO_TS = { ".js": [".ts", ".tsx"], ".jsx": [".tsx"], ".mjs": [".mts"] };

/**
 * String literals that can be module specifiers: relative (`./x`, `../x`,
 * `.`, `..`) or aliased (`@/x`, `@shared/x`). Template literals are only
 * matched when they hold no `${`.
 */
export const SPECIFIER_LITERAL = /(["'`])((?:\.\.?(?:\/[^"'`\n$]*)?|@\/[^"'`\n$]*|@shared\/[^"'`\n$]*))\1/g;

export function listTrackedFiles(root = ROOT) {
  const out = execFileSync("git", ["ls-files", "-z"], { cwd: root, maxBuffer: 256 * 1024 * 1024 });
  return out
    .toString("utf8")
    .split("\0")
    .filter(Boolean)
    .filter((file) => fs.existsSync(path.join(root, file)));
}

/** Extension of a path as the resolver sees it (`.d.ts` counts as one). */
export function fullExt(file) {
  if (file.endsWith(".d.ts")) return ".d.ts";
  return posix.extname(file);
}

export function stripExt(file) {
  const ext = fullExt(file);
  return ext ? file.slice(0, -ext.length) : file;
}

export function createResolver(fileSet) {
  /**
   * Resolve `spec` written in `fromFile` (repo-relative posix path).
   * Returns { target, form, alias, query, ext } or null when it does not
   * resolve to a tracked file. `form` records how the specifier names the
   * file so it can be rebuilt the same way: exact | noext | jsext | dir.
   */
  return function resolve(fromFile, rawSpec) {
    const queryAt = rawSpec.search(/[?#]/);
    const spec = queryAt >= 0 ? rawSpec.slice(0, queryAt) : rawSpec;
    const query = queryAt >= 0 ? rawSpec.slice(queryAt) : "";
    let alias = null;
    let base;
    if (spec.startsWith("@/")) {
      alias = "@/";
      base = "client/src/" + spec.slice(2);
    } else if (spec.startsWith("@shared/")) {
      alias = "@shared/";
      base = "shared/" + spec.slice(8);
    } else {
      base = posix.join(posix.dirname(fromFile), spec);
    }
    base = posix.normalize(base).replace(/\/+$/, "");
    if (base.startsWith("../")) return null;
    const hit = (target, form, ext = null) => ({ target, form, alias, query, ext });
    if (fileSet.has(base)) return hit(base, "exact");
    const jsExt = posix.extname(base);
    if (JS_TO_TS[jsExt]) {
      for (const tsExt of JS_TO_TS[jsExt]) {
        const candidate = base.slice(0, -jsExt.length) + tsExt;
        if (fileSet.has(candidate)) return hit(candidate, "jsext", jsExt);
      }
    }
    for (const ext of RESOLVE_EXTS) {
      if (fileSet.has(base + ext)) return hit(base + ext, "noext", ext);
    }
    for (const ext of RESOLVE_EXTS) {
      if (fileSet.has(`${base}/index${ext}`)) return hit(`${base}/index${ext}`, "dir", ext);
    }
    return null;
  };
}

/** Rebuild a specifier for `target` written from `fromFile`, keeping its form. */
export function buildSpecifier(fromFile, target, resolution) {
  let p = target;
  if (resolution.form === "noext") p = p.slice(0, -resolution.ext.length);
  else if (resolution.form === "jsext") p = stripExt(p) + resolution.ext;
  else if (resolution.form === "dir") p = posix.dirname(p);
  let spec;
  if (resolution.alias === "@/" && p.startsWith("client/src/")) spec = "@/" + p.slice("client/src/".length);
  else if (resolution.alias === "@shared/" && p.startsWith("shared/")) spec = "@shared/" + p.slice("shared/".length);
  else {
    spec = posix.relative(posix.dirname(fromFile), p) || ".";
    if (!spec.startsWith(".")) spec = "./" + spec;
  }
  return spec + resolution.query;
}

/** All specifier literals in `source` that resolve, with their offsets. */
const BARE_DIRECTORY = /^\.\.?\/?$/;
const IMPORT_LEAD = /(?:\bfrom|\bimport\s*\(|\bimport|\brequire\s*\(|\bvi\.(?:mock|doMock|unmock|importActual)\s*\()\s*$/;

export function scanSpecifiers(file, source, resolve) {
  const found = [];
  SPECIFIER_LITERAL.lastIndex = 0;
  let match;
  while ((match = SPECIFIER_LITERAL.exec(source))) {
    const spec = match[2];
    // "." and ".." are also ordinary strings (split("."), SQL "a"."b"): they
    // name a directory index only right after from / import( / require( / vi.mock(.
    if (BARE_DIRECTORY.test(spec) && !IMPORT_LEAD.test(source.slice(Math.max(0, match.index - 40), match.index))) continue;
    const resolution = resolve(file, spec);
    if (!resolution) continue;
    found.push({ spec, start: match.index + 1, end: match.index + 1 + spec.length, resolution });
  }
  return found;
}

/**
 * Import edges of the tracked code files under `roots`:
 * Map<file, Set<target>> plus the reverse map.
 */
export function buildImportGraph(files, roots) {
  const fileSet = new Set(files);
  const resolve = createResolver(fileSet);
  const imports = new Map();
  const importedBy = new Map();
  for (const file of files) {
    if (!SCANNED_FILE.test(file) || !inRoots(file, roots)) continue;
    const source = fs.readFileSync(path.join(ROOT, file), "utf8");
    const targets = new Set();
    for (const { resolution } of scanSpecifiers(file, source, resolve)) {
      if (resolution.target === file) continue;
      targets.add(resolution.target);
      if (!importedBy.has(resolution.target)) importedBy.set(resolution.target, new Set());
      importedBy.get(resolution.target).add(file);
    }
    imports.set(file, targets);
  }
  return { fileSet, resolve, imports, importedBy };
}

/** Root-level files (vite/vitest/eslint configs) are always scanned. */
export function inRoots(file, roots) {
  return !file.includes("/") || roots.some((root) => file.startsWith(root));
}

export const GRAPH_ROOTS = ["client/", "server/", "shared/", "tests/", "scripts/", "training/", "desktop/", "build/", "deploy/", "migrations/", ".agents/"];

const EXTRACTED_MARKER = /Extracted from \.\/([\w.@-]+\.(?:ts|tsx|js|mjs|jsx|css))\b/;

/**
 * The original a split fragment names in its `// Extracted from ./X` marker
 * (first 600 bytes, as scripts/lib/readModuleFamily.mjs reads it), as a
 * repo-relative path in the fragment's folder, or null. Families are only
 * found within one folder, so a fragment must stay next to its original.
 */
export function extractedFrom(file) {
  let head;
  try {
    const fd = fs.openSync(path.join(ROOT, file), "r");
    try {
      const buffer = Buffer.alloc(600);
      head = buffer.subarray(0, fs.readSync(fd, buffer, 0, 600, 0)).toString("utf8");
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
  const match = EXTRACTED_MARKER.exec(head);
  return match ? posix.join(posix.dirname(file), match[1]) : null;
}
