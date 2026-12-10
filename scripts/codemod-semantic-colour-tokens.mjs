#!/usr/bin/env node
/**
 * codemod-semantic-colour-tokens.mjs
 *
 * Rewrites raw Tailwind palette utilities in client source to the semantic
 * colour tokens defined in client/src/styles/foundation/index-theme-tokens.css,
 * one module (directory) at a time:
 *
 *   green, emerald           -> success      bg-success / bg-success-soft /
 *   red, rose                -> destructive  text-success-soft-foreground /
 *   amber, yellow, orange    -> warning      border-success-soft-border ...
 *   slate, gray, zinc,
 *   neutral, stone           -> text-foreground, text-muted-foreground,
 *                               bg-muted, border-border
 *
 * The tokens carry their own dark value, so a `dark:` utility of the same kind
 * and colour group is dropped when its light counterpart was rewritten in the
 * same string. Blue, indigo, purple, violet, sky and fuchsia are not touched:
 * those families are aliased to one hue per shell (the colour-alias layer whose
 * removal is an open owner decision), and the categorical palettes in
 * lib/statusColors.ts deliberately keep distinct hues.
 *
 * A string is left alone when it paints a dark surface in the light theme
 * (bg-*-800/900/950 or bg-black without dark:), because muted/foreground text
 * tokens assume a light surface there.
 *
 * Usage:
 *   node scripts/codemod-semantic-colour-tokens.mjs <dir-or-file> [...]          # dry run, prints counts
 *   node scripts/codemod-semantic-colour-tokens.mjs --write <dir-or-file> [...]  # rewrite files
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const GROUPS = {
  green: "success",
  emerald: "success",
  red: "destructive",
  rose: "destructive",
  amber: "warning",
  yellow: "warning",
  orange: "warning",
  slate: "neutral",
  gray: "neutral",
  zinc: "neutral",
  neutral: "neutral",
  stone: "neutral",
};

/** Files whose palette use is categorical on purpose. */
const SKIPPED_FILES = new Set(["client/src/lib/statusColors.ts"]);

const FAMILIES =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const TOKEN = new RegExp(
  `(?<![\\w-])((?:[\\w-]+:)*)(!?)(bg|text|border(?:-[trblxyse])?|divide)-(${FAMILIES})-(50|[1-9]00|950)(?:\\/(\\d+))?(?![\\w/-])`,
  "g"
);
const DARK_SURFACE = new RegExp(`(?<![\\w:-])bg-(?:(?:${FAMILIES})-(?:800|900|950)|black)(?![\\w-])`);
const STRING_LITERAL = /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g;

/** The semantic replacement for one utility without variants, or null to keep it. */
export function mapUtility(kind, family, shade, alpha) {
  const group = GROUPS[family];
  if (!group) return null;
  const step = Number(shade);
  const tinted = alpha !== undefined && Number(alpha) <= 30;
  if (group === "neutral") {
    if (kind === "text") {
      if (alpha !== undefined) return null;
      if (step >= 400 && step <= 600) return "text-muted-foreground";
      if (step >= 700) return "text-foreground";
      return null;
    }
    if (kind === "bg") {
      if ((step <= 100 && alpha === undefined) || (tinted && step >= 300 && step <= 600)) return "bg-muted";
      return null;
    }
    if (kind.startsWith("border") || kind === "divide") {
      if (step >= 100 && step <= 300 && alpha === undefined) return `${kind}-border`;
      return null;
    }
    return null;
  }
  if (kind === "text") {
    if (alpha !== undefined) return null;
    return step >= 500 ? `text-${group}-soft-foreground` : null;
  }
  if (kind === "bg") {
    if ((step <= 200 && alpha === undefined) || (tinted && step >= 300 && step <= 700)) return `bg-${group}-soft`;
    // Solid fills only for destructive: its dark value stays deep enough for white
    // text, while the dark success and warning fills are too light for text-white.
    if (step >= 500 && step <= 700 && alpha === undefined && group === "destructive") return `bg-${group}`;
    return null;
  }
  if (kind.startsWith("border")) {
    if ((step >= 100 && step <= 300 && alpha === undefined) || (alpha !== undefined && step >= 300 && step <= 700)) {
      return `${kind}-${group}-soft-border`;
    }
    if (step >= 400 && step <= 700 && alpha === undefined) return `${kind}-${group}`;
    return null;
  }
  return null;
}

function variantsOf(prefix) {
  return prefix ? prefix.slice(0, -1).split(":") : [];
}

function kindKey(kind) {
  return kind.startsWith("border") ? "border" : kind;
}

/** Rewrites the class tokens inside one string literal's text. */
export function transformClassText(text) {
  if (DARK_SURFACE.test(text)) return { text, changed: 0 };
  const mapped = new Set();
  // Status groups painted as a solid fill in this string: their text sits on the fill.
  const solidGroups = new Set();
  for (const [, prefix, , kind, family, shade, alpha] of text.matchAll(TOKEN)) {
    const step = Number(shade);
    const group = GROUPS[family];
    if (prefix === "" && kind === "bg" && alpha === undefined && step >= 500 && step <= 700 && group !== "neutral") {
      if (group) solidGroups.add(group);
    }
  }
  let changed = 0;
  let output = text.replace(TOKEN, (match, prefix, bang, kind, family, shade, alpha) => {
    const variants = variantsOf(prefix);
    if (variants.includes("dark")) return match;
    const replacement = mapUtility(kind, family, shade, alpha);
    if (!replacement) return match;
    let finalReplacement = replacement;
    if (kind === "text" && solidGroups.has(GROUPS[family])) {
      // Text on a raw success/warning fill stays raw until the fill itself has a token.
      if (GROUPS[family] !== "destructive") return match;
      finalReplacement = "text-destructive-foreground";
    }
    // A hover/active shade of a solid fill keeps a visible change on the token.
    if (variants.length > 0 && /^bg-(success|warning|destructive)$/.test(replacement)) {
      finalReplacement = `${replacement}/90`;
    }
    mapped.add(`${variants.join(":")}|${kindKey(kind)}|${GROUPS[family]}`);
    changed += 1;
    return `${prefix}${bang}${finalReplacement}`;
  });
  output = output.replace(TOKEN, (match, prefix, _bang, kind, family) => {
    const variants = variantsOf(prefix);
    if (variants[0] !== "dark" || !GROUPS[family]) return match;
    const rest = variants.slice(1).join(":");
    if (!mapped.has(`${rest}|${kindKey(kind)}|${GROUPS[family]}`)) return match;
    changed += 1;
    return "\uE000";
  });
  // U+E000 (private use) marks a removed class; it does not occur in source text.
  if (changed > 0) output = output.replace(/[ \t]+\uE000|\uE000[ \t]*/g, "");
  return { text: output, changed };
}

/** Rewrites every string literal in a source file. */
export function transformSource(source) {
  let changed = 0;
  const text = source.replace(STRING_LITERAL, (literal) => {
    const quote = literal[0];
    const inner = literal.slice(1, -1);
    if (quote === "`" && inner.includes("${")) {
      // Only the static chunks of a template are rewritten, but they share one context.
      const result = transformClassText(inner);
      changed += result.changed;
      return `${quote}${result.text}${quote}`;
    }
    const result = transformClassText(inner);
    changed += result.changed;
    return `${quote}${result.text}${quote}`;
  });
  return { text, changed };
}

function listFiles(target) {
  const stat = fs.statSync(target);
  if (stat.isFile()) return [target];
  const files = [];
  for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
    const full = path.join(target, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "__tests__") files.push(...listFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) files.push(full);
  }
  return files;
}

function main() {
  const args = process.argv.slice(2);
  const write = args.includes("--write");
  const targets = args.filter((arg) => arg !== "--write");
  if (targets.length === 0) {
    console.error("Usage: node scripts/codemod-semantic-colour-tokens.mjs [--write] <dir-or-file> [...]");
    process.exit(2);
  }
  let total = 0;
  for (const target of targets) {
    for (const file of listFiles(target)) {
      const relative = path.relative(process.cwd(), file).replaceAll(path.sep, "/");
      if (SKIPPED_FILES.has(relative)) continue;
      const source = fs.readFileSync(file, "utf8");
      const { text, changed } = transformSource(source);
      if (changed === 0) continue;
      total += changed;
      console.log(`${changed}\t${relative}`);
      if (write) fs.writeFileSync(file, text);
    }
  }
  console.log(`${write ? "Rewrote" : "Would rewrite"} ${total} utilities.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
