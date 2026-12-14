#!/usr/bin/env node
/**
 * audit-type-escapes.mjs
 *
 * Type escapes are forbidden outright in server/, client/src, shared/, tests/
 * and scripts/ (tests are held to the same rule as the code they exercise):
 * no `any` in a type position (`: any`, `as any`, `any[]`, `Promise<any>`, ...)
 * no double cast through `unknown` (`value as unknown as Target`), no
 * `as never` (which satisfies any parameter by claiming the value cannot exist),
 * and no `@ts-ignore` / `@ts-expect-error`. ESLint enforces the `any` and directive rules at
 * error level (@typescript-eslint/no-explicit-any, @typescript-eslint/ban-ts-comment);
 * this audit is the independent AST count that also covers files ESLint
 * ignores (server/vite.ts and the TypeScript under scripts/) and directives inside strings or comments.
 *
 * It replaced the per-file type-escape ratchet once that baseline reached zero:
 * there is no baseline and no ceiling, so a single escape fails.
 *
 * Why the counts come from the AST rather than a grep
 * ---------------------------------------------------
 * `grep -c ": any"` reports matches that are not type escapes at all — the
 * word appears in comments ("accepts any of the three"), in string literals,
 * and in JSX text. So the audit parses each file and counts `AnyKeyword`
 * nodes, which exist only in type positions. `: any` and `as any` are counted
 * separately because an `as any` discards a type the compiler already had.
 *
 * Usage:
 *   npm run audit:type-escapes
 *   node scripts/audit-type-escapes.mjs --json
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Where escapes are forbidden. Declaration files are vendored shims and are skipped. */
export const TYPE_ESCAPE_SCAN = {
  roots: ["server", "client/src", "shared", "tests", "scripts"],
  extensions: [".ts", ".tsx", ".mts", ".cts"],
  excludeDirectories: ["node_modules", "dist", "build"],
};

/** Directives that switch the compiler off for a line. */
const SUPPRESSION_PATTERN = /@ts-(ignore|expect-error)\b/g;

function normalizeRelativePath(absolutePath) {
  return path.relative(projectRoot, absolutePath).split(path.sep).join("/");
}

function collectSourceFiles(root, scanConfig, output) {
  const absoluteRoot = path.join(projectRoot, root);
  if (!fs.existsSync(absoluteRoot)) return;

  for (const entry of fs.readdirSync(absoluteRoot, { withFileTypes: true })) {
    if (entry.isDirectory() && scanConfig.excludeDirectories.includes(entry.name)) continue;

    const absolutePath = path.join(absoluteRoot, entry.name);
    if (entry.isDirectory()) {
      collectSourceFiles(normalizeRelativePath(absolutePath), scanConfig, output);
      continue;
    }

    const relativePath = normalizeRelativePath(absolutePath);
    if (!scanConfig.extensions.includes(path.extname(entry.name))) continue;
    // Tests are held to the same rule as source, but declaration files are
    // often vendored shims where `any` is the accurate description.
    if (/\.d\.[cm]?ts$/.test(relativePath)) continue;
    output.push(relativePath);
  }
}

/**
 * Counts type escapes in one file.
 *
 * `as any` is detected by walking up from the AnyKeyword to its parent: an
 * AsExpression whose type is that keyword. Everything else in a type position
 * is an explicit annotation. The two are disjoint, so explicitAny + asAny is
 * the total number of AnyKeyword nodes and nothing is counted twice.
 */
export function countFileEscapes(relativePath, source) {
  const sourceFile = ts.createSourceFile(
    relativePath,
    source,
    ts.ScriptTarget.Latest,
    /* setParentNodes */ true,
    relativePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );

  let explicitAny = 0;
  let asAny = 0;
  let drizzleRowCasts = 0;
  let doubleCasts = 0;
  let asNever = 0;

  const isAssertion = (node) => ts.isAsExpression(node) || ts.isTypeAssertionExpression(node);
  const unwrap = (node) => (ts.isParenthesizedExpression(node) ? unwrap(node.expression) : node);

  const visit = (node) => {
    if (isAssertion(node)) {
      if (node.type.kind === ts.SyntaxKind.NeverKeyword) asNever += 1;
      // `x as unknown as T`: the inner assertion to unknown exists only to make
      // the outer one compile, so it is one escape however it is spelled.
      const inner = unwrap(node.expression);
      if (isAssertion(inner) && inner.type.kind === ts.SyntaxKind.UnknownKeyword) doubleCasts += 1;
    }
    if (node.kind === ts.SyntaxKind.AnyKeyword) {
      const parent = node.parent;
      if (parent && ts.isAsExpression(parent) && parent.type === node) {
        asAny += 1;
        // `(result as any).rows` — the Drizzle result cast. The AsExpression is
        // wrapped in parentheses, so the property access is the grandparent.
        const outer = ts.isParenthesizedExpression(parent.parent) ? parent.parent.parent : parent.parent;
        if (outer && ts.isPropertyAccessExpression(outer) && outer.name.text === "rows") {
          drizzleRowCasts += 1;
        }
      } else {
        explicitAny += 1;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);

  const suppressions = (source.match(SUPPRESSION_PATTERN) ?? []).length;

  return { explicitAny, asAny, suppressions, drizzleRowCasts, doubleCasts, asNever };
}

function totalOf(counts) {
  return counts.explicitAny + counts.asAny + counts.suppressions + counts.doubleCasts + counts.asNever;
}

export function auditTypeEscapes() {
  const failures = [];
  const files = [];

  const sourcePaths = [];
  for (const root of TYPE_ESCAPE_SCAN.roots) {
    collectSourceFiles(root, TYPE_ESCAPE_SCAN, sourcePaths);
  }
  sourcePaths.sort();

  for (const relativePath of sourcePaths) {
    const source = fs.readFileSync(path.join(projectRoot, relativePath), "utf8");
    const counts = countFileEscapes(relativePath, source);
    const total = totalOf(counts);
    if (total === 0) continue;
    files.push({ path: relativePath, ...counts, total });
    failures.push(
      `${relativePath} has ${total} type escape(s) (${counts.explicitAny} \`: any\`, ${counts.asAny} \`as any\`, ` +
        `${counts.doubleCasts} \`as unknown as\`, ${counts.asNever} \`as never\`, ${counts.suppressions} suppressions). ` +
        `Type escapes are not allowed: type the value instead.`
    );
  }

  return {
    failures,
    files,
    summary: {
      scannedFiles: sourcePaths.length,
      filesWithEscapes: files.length,
      explicitAny: files.reduce((sum, file) => sum + file.explicitAny, 0),
      asAny: files.reduce((sum, file) => sum + file.asAny, 0),
      suppressions: files.reduce((sum, file) => sum + file.suppressions, 0),
      doubleCasts: files.reduce((sum, file) => sum + file.doubleCasts, 0),
      asNever: files.reduce((sum, file) => sum + file.asNever, 0),
      drizzleRowCasts: files.reduce((sum, file) => sum + file.drizzleRowCasts, 0),
      typeEscapeTotal: files.reduce((sum, file) => sum + file.total, 0),
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const report = auditTypeEscapes();

  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(report, null, 2));
    process.exit(report.failures.length > 0 ? 1 : 0);
  }

  if (report.failures.length > 0) {
    console.error(report.failures.join("\n"));
    process.exitCode = 1;
  } else {
    const { summary } = report;
    console.log(
      `Type escapes verified across ${summary.scannedFiles} files: ${summary.typeEscapeTotal} total ` +
        `(${summary.explicitAny} \`: any\`, ${summary.asAny} \`as any\`, ${summary.doubleCasts} \`as unknown as\`, ` +
        `${summary.asNever} \`as never\`, ${summary.suppressions} suppressions) ` +
        `in ${summary.filesWithEscapes} files.`
    );
  }
}
