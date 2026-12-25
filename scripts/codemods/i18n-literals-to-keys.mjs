#!/usr/bin/env node
/**
 * i18n codemod (system audit 2026-12-09 item 3.1): moves English interface
 * literals of one module into its keyed catalog.
 *
 *   node scripts/codemods/i18n-literals-to-keys.mjs --module retail client/src/pages/retail [more paths] [--dry-run]
 *     [--catalog-dir <dir>]   (default client/src/i18n/catalog)
 *
 * Converts, inside React components and hooks:
 *   - JSX text, merged with neighbouring simple expressions into one message
 *     ("Total: {count} items" -> tNode("retail.x.totalItems", { count }))
 *   - placeholder / title / aria-label / alt / label / description props
 *   - toast({ title, description }) strings and simple template literals
 * In plain functions (event helpers, render helpers) it uses <module>Text()/
 * <module>Node(), which follow the page language at call time. Module-level
 * constants are left alone (they are evaluated before a language is known).
 * Inline elements (<strong>, <Link>) stay inside their sentence as parameters,
 * `n === 1 ? "" : "s"` becomes _one/_other plural keys, and the literal
 * branches of `a ? "Open" : "Closed"` get their own keys. A file that already
 * uses the module's catalog is extended in place.
 *
 * New keys are written to client/src/i18n/catalog/<module>.en.json; ar/fr files
 * are created empty if missing and filled by i18n-seed-translations.mts.
 * Run prettier on the changed files afterwards.
 */
import fs from "node:fs";
import path from "node:path";
import MagicString from "magic-string";
import {
  TOAST_PROPERTIES,
  TRANSLATED_ATTRIBUTES,
  cookJsxText,
  elementName,
  isProtectedJsx,
  isTranslatableText,
  parseSource,
  toastMessageIndex,
  traverse,
} from "./lib/i18nLiteralScan.mjs";
import { KeyAllocator, makeScopeClassifier, quote, resolveScope } from "./lib/i18nCodemodHelpers.mjs";
import {
  buildMessage,
  hasRawText,
  isValueExpression,
  translateLeaves,
  trimSpace,
  valuePiece,
  visibleText,
} from "./lib/i18nMessageExpressions.mjs";
import { catalogSource, resolveNames, writeHooks, writeImports } from "./lib/i18nCodemodOutput.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..");
let CATALOG_DIR = path.join(ROOT, "client/src/i18n/catalog");
const STRING_ONLY_ELEMENTS = new Set(["option", "title", "textarea"]);
/** Elements that sit inside a sentence. */
const INLINE_ELEMENTS = new Set(["strong", "b", "em", "i", "u", "span", "small", "a", "code", "kbd", "Link"]);
const SEPARATOR_FIRST = /^\s*[·•|–—]/;
const SEPARATOR_LAST = /[·•|–—]\s*$/;
const MAX_PASSES = 6;

function parseArgs(argv) {
  const args = { module: null, paths: [], dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--module") args.module = argv[++i];
    else if (argv[i] === "--dry-run") args.dryRun = true;
    else if (argv[i] === "--catalog-dir") CATALOG_DIR = path.resolve(argv[++i]);
    else args.paths.push(argv[i]);
  }
  if (!args.module || !/^[a-z][a-z0-9-]*$/.test(args.module) || args.paths.length === 0) {
    console.error("usage: i18n-literals-to-keys.mjs --module <name> <file-or-dir>... [--dry-run]");
    process.exit(2);
  }
  return args;
}


function listFiles(target) {
  const absolute = path.resolve(ROOT, target);
  const stat = fs.statSync(absolute);
  if (stat.isFile()) return [absolute];
  const out = [];
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    const full = path.join(absolute, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else if (/\.(tsx|ts)$/.test(entry.name) && !/\.(test|spec|stories)\.tsx?$/.test(entry.name) && !/\.d\.ts$/.test(entry.name))
      out.push(full);
  }
  return out;
}

function readJson(file) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
}

function writeJson(file, value) {
  const sorted = Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(file, `${JSON.stringify(sorted, null, 2)}\n`);
}

/** Converts one file in passes: the text inside an inline element first, then the sentence around it. */
function transformFile(file, module, allocator) {
  let source = fs.readFileSync(file, "utf8");
  let replacements = 0;
  let reason = "nothing to convert";
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const result = new FilePass(source, file, module, allocator).run();
    if (!result.changed) {
      reason = result.reason;
      break;
    }
    replacements += result.replacements;
    source = result.output;
  }
  return { changed: replacements > 0, replacements, output: source, reason };
}

class FilePass {
  constructor(source, file, module, allocator) {
    Object.assign(this, { source, file, module, allocator });
    this.out = new MagicString(source);
    this.hookScopes = new Map(); // function node -> { usesT, usesNode }
    this.uses = { text: false, message: false };
    this.replacements = 0;
    this.handled = new Set();
    this.written = []; // ranges replaced in this pass; the next pass looks inside them
  }

  run() {
    try {
      this.ast = parseSource(this.source, this.file);
    } catch (error) {
      return { changed: false, reason: `parse error: ${error.message}` };
    }
    const { names, hooks } = resolveNames(this.ast, this.module);
    if (!names) return { changed: false, reason: "name collision" };
    this.names = names;
    this.isHookScope = makeScopeClassifier(this.ast);
    this.visit();
    if (this.replacements === 0) return { changed: false, reason: "nothing to convert" };
    const { ast, out, source, module, hookScopes } = this;
    writeHooks({ out, source, names, hookScopes, hooks });
    writeImports({
      ast,
      out,
      module,
      names,
      usesHook: hookScopes.size > 0,
      usesText: this.uses.text,
      usesMessage: this.uses.message,
    });
    return { changed: true, replacements: this.replacements, output: out.toString() };
  }

  visit() {
    const children = (elementPath) => this.convertChildren(elementPath);
    traverse(this.ast, {
      JSXElement: children,
      JSXFragment: children,
      JSXAttribute: (attributePath) => this.convertAttribute(attributePath),
      CallExpression: (callPath) => this.convertToast(callPath),
    });
  }

  /** The call for a message as a string (props, toasts, option text), or null where no language is known. */
  textCall(scope, message) {
    if (!scope) return null;
    const args = this.messageArguments(message);
    if (scope.kind === "hook") {
      this.hookUse(scope).usesT = true;
      return `${this.names.t}(${args})`;
    }
    this.uses.text = true;
    return `${this.names.text}(${args})`;
  }

  /** The JSX child for a message; outside a component body a small component that follows the language. */
  childNode(scope, message) {
    if (scope?.kind === "hook") {
      if (!message.params) return { expression: this.textCall(scope, message) };
      this.hookUse(scope).usesNode = true;
      return { expression: `${this.names.tNode}(${this.messageArguments(message)})` };
    }
    this.uses.message = true;
    const params = message.params ? ` params={${message.params}}` : "";
    return { element: `<${this.names.message} k=${quote(this.keyFor(message))}${params} />` };
  }

  hookUse(scope) {
    const entry = this.hookScopes.get(scope.fn.node) ?? { usesT: false, usesNode: false };
    this.hookScopes.set(scope.fn.node, entry);
    return entry;
  }

  keyFor(message) {
    return this.allocator.allocate(message.text, message.one);
  }

  messageArguments(message) {
    return `${quote(this.keyFor(message))}${message.params ? `, ${message.params}` : ""}`;
  }

  scopeOf(nodePath) {
    return resolveScope(nodePath, this.isHookScope);
  }

  isWritten({ start, end }) {
    return this.written.some((range) => start >= range.start && end <= range.end);
  }

  overwrite(start, end, text) {
    this.written.push({ start, end });
    this.out.overwrite(start, end, text);
    this.replacements += 1;
  }

  /** A prop or toast value: a literal, a template, or an expression with literal branches. */
  convertValue(valuePath, wrapInBraces) {
    const { node } = valuePath;
    if (this.isWritten(node) || !isValueExpression(node)) return;
    const scope = this.scopeOf(valuePath);
    if (!scope) return;
    const emit = (message) => this.textCall(scope, message);
    const result = translateLeaves(node, { source: this.source, emit });
    if (!result?.changed) return;
    this.overwrite(node.start, node.end, wrapInBraces ? `{${result.source}}` : result.source);
  }

  convertAttribute(attributePath) {
    const { name, value } = attributePath.node;
    const attribute = name.type === "JSXIdentifier" ? name.name : "";
    if (!value || !TRANSLATED_ATTRIBUTES.has(attribute) || isProtectedJsx(attributePath)) return;
    if (value.type === "StringLiteral") this.convertValue(attributePath.get("value"), true);
    else if (value.type === "JSXExpressionContainer") this.convertValue(attributePath.get("value.expression"), false);
  }

  convertToast(callPath) {
    const position = toastMessageIndex(callPath.node);
    if (position < 0) return;
    const argument = callPath.get(`arguments.${position}`);
    if (!argument?.node || !argument.isObjectExpression()) return;
    for (const property of argument.get("properties")) {
      if (!property.isObjectProperty() || property.node.computed || property.node.shorthand) continue;
      const key = property.node.key.type === "Identifier" ? property.node.key.name : property.node.key.value;
      if (TOAST_PROPERTIES.has(key)) this.convertValue(property.get("value"), false);
    }
  }

  convertChildren(elementPath) {
    if (this.isWritten(elementPath.node)) return;
    let run = [];
    const flush = () => {
      this.convertRun(elementPath, run);
      run = [];
    };
    for (const child of elementPath.get("children")) {
      if (this.belongsToSentence(child)) run.push(child);
      else {
        flush();
        if (child.isJSXExpressionContainer()) this.convertLoneExpression(elementPath, child);
      }
    }
    flush();
  }

  belongsToSentence(child) {
    if (child.isJSXText()) return true;
    if (child.isJSXExpressionContainer()) return isValueExpression(child.node.expression);
    return child.isJSXElement() && INLINE_ELEMENTS.has(elementName(child)) && child.node.children.length > 0;
  }

  /** `{a ? "Open" : "Closed"}` or `{`Page ${n}`}` with no sentence around it. */
  convertLoneExpression(elementPath, child) {
    const { expression } = child.node;
    if (this.handled.has(child.node) || expression.type === "StringLiteral" || !isValueExpression(expression)) return;
    if (isProtectedJsx(child)) return;
    const scope = this.scopeOf(child);
    const emit = this.leafEmitter(elementPath, scope);
    const result = translateLeaves(expression, { source: this.source, emit });
    if (!result?.changed) return;
    this.handled.add(child.node);
    this.overwrite(expression.start, expression.end, result.source);
  }

  leafEmitter(elementPath, scope) {
    const stringOnly = STRING_ONLY_ELEMENTS.has(elementName(elementPath));
    return (message) => {
      if (scope?.kind === "hook" || stringOnly) return this.textCall(scope, message);
      return this.childNode(scope, message).element;
    };
  }

  literalText(piece) {
    if (piece.isJSXText()) return cookJsxText(piece.node.value);
    if (piece.isJSXExpressionContainer() && piece.node.expression.type === "StringLiteral")
      return piece.node.expression.value;
    return null;
  }

  /**
   * Drops edge pieces that are not part of the sentence: blanks, fixed inline
   * elements ("<b>Note:</b> ...") and elements set apart by a separator.
   */
  trimRun(run) {
    const pieces = [...run];
    const joined = (list) => list.map((piece) => (piece.isJSXElement() ? "x" : (this.literalText(piece) ?? "x"))).join("");
    const isOutside = (piece, setApart) =>
      piece.isJSXElement() ? setApart || this.isFixedElement(piece) : /^[ \t\r\n]*$/.test(this.literalText(piece) ?? "-");
    while (pieces.length && isOutside(pieces[0], SEPARATOR_FIRST.test(joined(pieces.slice(1))))) pieces.shift();
    while (pieces.length && isOutside(pieces.at(-1), SEPARATOR_LAST.test(joined(pieces.slice(0, -1))))) pieces.pop();
    return pieces;
  }

  isFixedElement(piece) {
    return piece.node.children.every((child) => {
      if (child.type === "JSXText") return true;
      const call = child.type === "JSXExpressionContainer" ? child.expression : null;
      return call?.type === "CallExpression" && call.arguments.length === 1 && call.callee.name === this.names.t;
    });
  }

  convertRun(elementPath, fullRun) {
    const run = this.trimRun(fullRun);
    const readable = (piece) => {
      const literal = piece.isJSXElement() ? null : this.literalText(piece);
      return literal !== null && isTranslatableText(literal);
    };
    if (!run.some(readable)) {
      fullRun.filter((piece) => piece.isJSXExpressionContainer()).forEach((piece) => this.convertLoneExpression(elementPath, piece));
      return;
    }
    if (isProtectedJsx(run[0])) return;
    // The next pass takes the sentence once its inline elements are done.
    if (run.some((piece) => piece.isJSXElement() && hasRawText(piece))) return;
    const scope = this.scopeOf(run[0]);
    const stringOnly = STRING_ONLY_ELEMENTS.has(elementName(elementPath));
    if (stringOnly && (!scope || run.some((piece) => piece.isJSXElement()))) return;

    const message = this.runMessage(elementPath, run, scope, stringOnly);
    if (message) this.writeRun(run, scope, stringOnly, message);
  }

  runMessage(elementPath, run, scope, stringOnly) {
    const { source } = this;
    const emit = this.leafEmitter(elementPath, scope);
    const texts = run.map((piece) => (piece.isJSXElement() ? null : this.literalText(piece)));
    const pieces = run.map((piece, index) => {
      if (texts[index] !== null) return { text: texts[index] };
      if (piece.isJSXElement()) return { node: elementValue(piece), source: source.slice(piece.node.start, piece.node.end) };
      return valuePiece(piece.node.expression, { source, before: texts[index - 1], after: texts[index + 1], emit });
    });
    if (pieces.includes(null)) return null;
    const message = buildMessage(pieces, { rich: !stringOnly, keepNull: false });
    if (!message || !isTranslatableText(visibleText(message.text))) return null;
    return message;
  }

  writeRun(run, scope, stringOnly, message) {
    const first = run[0];
    const last = run[run.length - 1];
    let { start } = first.node;
    let { end } = last.node;
    const spaceBefore = (raw) => raw.length - raw.replace(/^[ \t\r\n]+/, "").length;
    const spaceAfter = (raw) => raw.length - raw.replace(/[ \t\r\n]+$/, "").length;
    if (first.isJSXText()) start += spaceBefore(first.node.extra.raw);
    if (last.isJSXText()) end -= spaceAfter(last.node.extra.raw);
    // Spaces outside [start, end) stay as JSX text. Spaces at the edges of a
    // {" ... "} literal do not, so they are written back explicitly.
    const text = message.text;
    const lead = first.isJSXText() ? "" : text.slice(0, spaceBefore(text));
    const trail = last.isJSXText() ? "" : text.slice(text.length - spaceAfter(text));
    const trimmed = { ...message, text: trimSpace(text), one: message.one === null ? null : trimSpace(message.one) };
    const child = stringOnly ? { expression: this.textCall(scope, trimmed) } : this.childNode(scope, trimmed);
    this.overwrite(
      start,
      end,
      `${lead ? `{${quote(lead)}}` : ""}${child.element ?? `{${child.expression}}`}${trail ? `{${quote(trail)}}` : ""}`
    );
    run.forEach((piece) => this.handled.add(piece.node));
  }
}

/** A `t("key")` call an earlier pass wrote: fixed text, so it names nothing. */
const isMessageCall = (node) =>
  node.type === "CallExpression" && node.arguments[0]?.type === "StringLiteral" && /(^t|^m?tm?|Node|Text)$/.test(node.callee.name ?? "");

/** The expression that names an inline element's parameter: its first value, else the tag. */
function elementValue(elementPath) {
  let value = null;
  elementPath.traverse({
    JSXExpressionContainer(inner) {
      const { expression } = inner.node;
      if (inner.parentPath.isJSXElement() && !value && !isMessageCall(expression)) value = expression;
    },
  });
  return value ?? { type: "Identifier", name: elementName(elementPath).toLowerCase() };
}

// ---------------------------------------------------------------- main

function main() {
  const args = parseArgs(process.argv.slice(2));
  fs.mkdirSync(CATALOG_DIR, { recursive: true });
  const enFile = path.join(CATALOG_DIR, `${args.module}.en.json`);
  const english = readJson(enFile);
  const allocator = new KeyAllocator(args.module, english);
  const files = args.paths.flatMap(listFiles).filter((file) => !file.includes(`${path.sep}i18n${path.sep}`));
  const changed = [];
  let total = 0;
  for (const file of files) {
    const result = transformFile(file, args.module, allocator);
    if (!result.changed) {
      if (result.reason !== "nothing to convert") console.warn(`skip ${path.relative(ROOT, file)}: ${result.reason}`);
      continue;
    }
    total += result.replacements;
    changed.push(path.relative(ROOT, file));
    if (!args.dryRun) fs.writeFileSync(file, result.output);
  }
  if (!args.dryRun && changed.length) {
    writeJson(enFile, english);
    for (const language of ["ar", "fr"]) {
      const file = path.join(CATALOG_DIR, `${args.module}.${language}.json`);
      if (!fs.existsSync(file)) writeJson(file, {});
    }
    const tsFile = path.join(CATALOG_DIR, `${args.module}.ts`);
    fs.writeFileSync(tsFile, catalogSource(args.module));
  }
  console.log(
    JSON.stringify({ module: args.module, files: changed.length, replacements: total, newKeys: allocator.added }, null, 2)
  );
  if (changed.length) console.log(changed.join("\n"));
}

main();
