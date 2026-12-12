#!/usr/bin/env node
/**
 * RTL codemod (system audit 2026-12-09 item 3.3).
 *
 *   node scripts/codemods/rtl-logical-utilities.mjs [paths...] [--dry-run] [--no-icons]
 *
 * 1. Rewrites physical Tailwind utilities in class strings to logical ones
 *    (ml-/mr- -> ms-/me-, pl-/pr- -> ps-/pe-, left-/right- -> start-/end-,
 *    text-left/right -> text-start/end, border-l/r -> border-s/e,
 *    rounded-l/r/tl/tr/bl/br -> rounded-s/e/ss/se/es/ee, float-left/right).
 *    Class strings with hand-written rtl:/ltr: variants and the
 *    `left-1/2 -translate-x-1/2` centring idiom are left alone.
 * 2. Mirrors lucide direction icons (chevrons/arrows) in RTL with
 *    `rtl:-scale-x-100` (or data-directional-icon when the class is dynamic),
 *    except icons that rotate (expand/collapse chevrons), are already
 *    mirrored, or live in components/ui (mirrored there by rtl-hardening CSS).
 *
 * Defaults to client/src. Run prettier on changed files afterwards.
 */
import fs from "node:fs";
import path from "node:path";
import MagicString from "magic-string";
import { traverse } from "./lib/i18nLiteralScan.mjs";
import { DIRECTIONAL_ICONS, MIRROR_CLASS, planRtlEdits } from "./lib/rtlSourceScan.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..");

export function listSourceFiles(target) {
  const absolute = path.resolve(ROOT, target);
  if (fs.statSync(absolute).isFile()) return [absolute];
  const out = [];
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    const full = path.join(absolute, entry.name);
    if (entry.isDirectory()) {
      if (!["node_modules", "i18n", "__tests__"].includes(entry.name)) out.push(...listSourceFiles(full));
    } else if (/\.(tsx|ts)$/.test(entry.name) && !/\.(test|spec|stories)\.tsx?$|\.d\.ts$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function lucideIconNames(ast) {
  const names = new Set();
  for (const node of ast.program.body) {
    if (node.type !== "ImportDeclaration" || node.source.value !== "lucide-react") continue;
    for (const specifier of node.specifiers) {
      if (specifier.type === "ImportSpecifier" && DIRECTIONAL_ICONS.has(specifier.imported.name))
        names.add(specifier.local.name);
    }
  }
  return names;
}

function planIconEdits(ast, source, out) {
  const icons = lucideIconNames(ast);
  if (!icons.size) return 0;
  let mirrored = 0;
  traverse(ast, {
    JSXOpeningElement(path) {
      const name = path.node.name;
      if (name.type !== "JSXIdentifier" || !icons.has(name.name)) return;
      const attributes = path.node.attributes;
      if (attributes.some((a) => a.type === "JSXSpreadAttribute")) return;
      const attr = (attrName) =>
        attributes.find((a) => a.type === "JSXAttribute" && a.name.type === "JSXIdentifier" && a.name.name === attrName);
      if (attr("data-directional-icon")) return;
      const className = attr("className");
      const classSource = className ? source.slice(className.start, className.end) : "";
      if (/rotate|scale-x|rtl:|ltr:/.test(classSource)) return;
      const value = className?.value;
      if (!className) {
        out.appendLeft(name.end, ` className="${MIRROR_CLASS}"`);
      } else if (value?.type === "StringLiteral") {
        out.appendLeft(value.end - 1, ` ${MIRROR_CLASS}`);
      } else if (value?.type === "JSXExpressionContainer" && value.expression.type === "StringLiteral") {
        out.appendLeft(value.expression.end - 1, ` ${MIRROR_CLASS}`);
      } else {
        out.appendLeft(name.end, ` data-directional-icon="true"`);
      }
      mirrored += 1;
    },
  });
  return mirrored;
}

function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const icons = !args.includes("--no-icons");
  const targets = args.filter((a) => !a.startsWith("--"));
  const files = (targets.length ? targets : ["client/src"]).flatMap(listSourceFiles);
  let converted = 0;
  let mirrored = 0;
  const changed = [];
  for (const file of files) {
    const source = fs.readFileSync(file, "utf8");
    let plan;
    try {
      plan = planRtlEdits(source, file);
    } catch (error) {
      console.warn(`skip ${path.relative(ROOT, file)}: ${error.message}`);
      continue;
    }
    const out = new MagicString(source);
    for (const edit of plan.edits) out.overwrite(edit.start, edit.end, edit.text);
    const relative = path.relative(ROOT, file);
    const fileMirrored = icons && !relative.startsWith("client/src/components/ui/") ? planIconEdits(plan.ast, source, out) : 0;
    if (!plan.converted && !fileMirrored) continue;
    converted += plan.converted;
    mirrored += fileMirrored;
    changed.push(relative);
    if (!dryRun) fs.writeFileSync(file, out.toString());
  }
  console.log(JSON.stringify({ files: changed.length, utilitiesConverted: converted, iconsMirrored: mirrored }, null, 2));
  if (changed.length) console.log(changed.join("\n"));
}

if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) main();
