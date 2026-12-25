/**
 * Finds user-visible English literals in client source: JSX text, common
 * string props (placeholder, title, aria-label, alt, label, description) and
 * toast({ title, description }) or saveErrorToast. Shared by the i18n codemod
 * (scripts/codemods/i18n-literals-to-keys.mjs) and the raw-literal ratchet
 * (scripts/audit-i18n-raw-literals.mjs) so both count the same thing.
 */
import { parse } from "@babel/parser";
import traverseModule from "@babel/traverse";

export const traverse = traverseModule.default ?? traverseModule;

export const TRANSLATED_ATTRIBUTES = new Set(["placeholder", "title", "aria-label", "alt", "label", "description"]);
export const TOAST_PROPERTIES = new Set(["title", "description"]);

/** Elements whose text is code or business data, never interface copy. */
const NON_TRANSLATED_ELEMENTS = new Set(["code", "pre", "kbd", "style", "script", "samp"]);
const PROTECTED_ATTRIBUTES = [
  "data-no-translate",
  "data-business-value",
  "data-business-row",
  "data-stock-name",
  "data-stock-group",
  "data-account-name",
  "data-article-code",
];

export function parseSource(source, filename) {
  return parse(source, {
    sourceType: "module",
    sourceFilename: filename,
    plugins: ["typescript", "jsx", "decorators-legacy"],
    errorRecovery: false,
  });
}

/**
 * JSX text the way React sees it (Babel's cleanJSXElementLiteralChild):
 * lines are trimmed except at the outer edges, empty lines dropped, the rest
 * joined with one space.
 */
export function cookJsxText(raw) {
  const lines = raw.split(/\r\n|\n|\r/);
  let lastNonEmptyLine = 0;
  for (let i = 0; i < lines.length; i++) if (/[^ \t]/.test(lines[i])) lastNonEmptyLine = i;
  let out = "";
  for (let i = 0; i < lines.length; i++) {
    const isFirstLine = i === 0;
    const isLastLine = i === lines.length - 1;
    const isLastNonEmptyLine = i === lastNonEmptyLine;
    let trimmed = lines[i].replace(/\t/g, " ");
    if (!isFirstLine) trimmed = trimmed.replace(/^[ ]+/, "");
    if (!isLastLine) trimmed = trimmed.replace(/[ ]+$/, "");
    if (trimmed) {
      if (!isLastNonEmptyLine) trimmed += " ";
      out += trimmed;
    }
  }
  return out;
}

const ACRONYM = /^[A-Z0-9&\-./+%()]{1,6}$/;
const CODE_TOKEN = /[_\\#@{}<>=|`$]|\.\w|^\/|\w\/\w|^[a-z]+[A-Z]\w*$/;
const DATE_FORMAT = /^[yMdHhmsaZ:\-/. ,]+$/;

/** Does this text read as interface copy a translator should see? */
export function isTranslatableText(text) {
  const value = text.trim();
  if (value.length < 2) return false;
  if (!/[A-Za-z]{2,}/.test(value)) return false;
  if (/https?:\/\/|www\./i.test(value)) return false;
  if (DATE_FORMAT.test(value)) return false;
  if (!/\s/.test(value)) {
    if (ACRONYM.test(value)) return false;
    if (CODE_TOKEN.test(value)) return false;
  }
  if (/&[#a-zA-Z0-9]+;/.test(value)) return false;
  return true;
}

function jsxName(node) {
  if (!node) return "";
  if (node.type === "JSXIdentifier") return node.name;
  if (node.type === "JSXMemberExpression") return `${jsxName(node.object)}.${jsxName(node.property)}`;
  if (node.type === "JSXNamespacedName") return `${node.namespace.name}:${node.name.name}`;
  return "";
}

export function elementName(elementPath) {
  return jsxName(elementPath.node.openingElement?.name);
}

/** Inside <code>, <pre>, or an element marked as business data. */
export function isProtectedJsx(path) {
  let current = path.parentPath;
  while (current) {
    if (current.isJSXElement()) {
      const name = elementName(current);
      if (NON_TRANSLATED_ELEMENTS.has(name)) return true;
      const attributes = current.node.openingElement.attributes;
      if (
        attributes.some(
          (attribute) => attribute.type === "JSXAttribute" && PROTECTED_ATTRIBUTES.includes(jsxName(attribute.name))
        )
      )
        return true;
    }
    current = current.parentPath;
  }
  return false;
}

/** The { title, description } of toast({ ... }) or saveErrorToast(toast, { ... }): its argument position, or -1. */
export function toastMessageIndex(node) {
  if (node.type !== "CallExpression") return -1;
  const callee = node.callee;
  if (callee.type === "Identifier" && callee.name === "saveErrorToast") return 1;
  if (callee.type === "Identifier") return callee.name === "toast" ? 0 : -1;
  if (callee.type === "MemberExpression" && !callee.computed && callee.property.type === "Identifier")
    return callee.property.name === "toast" ? 0 : -1;
  return -1;
}

function staticTemplateText(node) {
  return node.quasis.map((quasi) => quasi.value.cooked ?? "").join(" ");
}

/** Every remaining raw literal in one file, as { kind, text, line }. */
export function scanLiterals(source, filename) {
  const ast = parseSource(source, filename);
  const found = [];
  traverse(ast, {
    JSXText(path) {
      const text = cookJsxText(path.node.value);
      if (!isTranslatableText(text) || isProtectedJsx(path)) return;
      found.push({ kind: "jsx-text", text: text.trim(), line: path.node.loc.start.line });
    },
    JSXAttribute(path) {
      const name = jsxName(path.node.name);
      if (!TRANSLATED_ATTRIBUTES.has(name)) return;
      let value = path.node.value;
      if (value?.type === "JSXExpressionContainer") value = value.expression;
      let text = null;
      if (value?.type === "StringLiteral") text = value.value;
      else if (value?.type === "TemplateLiteral") text = staticTemplateText(value);
      if (text == null || !isTranslatableText(text) || isProtectedJsx(path)) return;
      found.push({ kind: `attr:${name}`, text: text.trim(), line: path.node.loc.start.line });
    },
    CallExpression(path) {
      const argument = path.node.arguments[toastMessageIndex(path.node)];
      if (argument?.type !== "ObjectExpression") return;
      for (const property of argument.properties) {
        if (property.type !== "ObjectProperty" || property.computed) continue;
        const key = property.key.type === "Identifier" ? property.key.name : property.key.value;
        if (!TOAST_PROPERTIES.has(key)) continue;
        let text = null;
        if (property.value.type === "StringLiteral") text = property.value.value;
        else if (property.value.type === "TemplateLiteral") text = staticTemplateText(property.value);
        if (text == null || !isTranslatableText(text)) continue;
        found.push({ kind: `toast:${key}`, text: text.trim(), line: property.loc.start.line });
      }
    },
  });
  return found;
}
