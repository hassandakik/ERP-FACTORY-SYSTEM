/**
 * Finds interface text that skips translation, for scripts/audit-i18n-coverage.mjs.
 *
 * It extends lib/i18nLiteralScan.mjs (plain JSX text, common props, toasts) with the shapes that
 * scan cannot see: text chosen by a condition (`{busy ? "Saving…" : "Save"}`), text in templates,
 * any prop or object field that names a label, confirm()/setError() messages, lists and wrapped
 * text inside JSX, fallback words (`name ?? "Unknown"`), and dates written with English month names.
 */
import { isProtectedJsx, isTranslatableText, parseSource, scanLiterals, traverse } from "../codemods/lib/i18nLiteralScan.mjs";

/** Props and object fields whose string is shown to the user. */
const TEXT_NAME =
  /^(?:title|description|header|label|message|heading|subtitle|placeholder|caption|hint|tooltip|alt|aria-label|empty(?:Text|Title|Message|Description|State)|\w+(?:Label|Title|Message|Description|Placeholder|Heading|Hint|Caption|Tooltip))$/;
const MESSAGE_CALL = /^(?:confirm|alert|prompt|send|mutate|set\w*(?:Error|Message))$/;
const ARABIC = /[\u0600-\u06ff]/;
/** Dates outside lib/format: their month and day names stay English in every language. */
const MONTH_OR_DAY_NAME = /MMM|EEE|LLL|ccc/;
/** Records kept or sent, not shown: an internal log line, a downloaded document's name. */
const NOT_SHOWN = /^(?:documentTitle)$/;
/** `["Admin"].includes(role)` and `type.startsWith("Transfer In")` compare; they show nothing. */
const COMPARISON = /^(?:includes|startsWith|endsWith|indexOf|has|get)$/;

/** A phrase a helper returns for display: "Up to {}", "{}m ago". Colour functions and codes do not match. */
const RETURNED_SENTENCE = /^[A-Z][a-z]+ [a-z]+|\b(?:ago|now)$/;

/** Every string an expression can evaluate to; template values become `{}`. */
function possibleTexts(node) {
  switch (node?.type) {
    case "StringLiteral":
      return [node.value];
    case "TemplateLiteral":
      return [node.quasis.map((quasi) => quasi.value.cooked ?? "").join("{}")];
    case "ConditionalExpression":
      return [...possibleTexts(node.consequent), ...possibleTexts(node.alternate)];
    case "LogicalExpression":
      return [...(node.operator === "&&" ? [] : possibleTexts(node.left)), ...possibleTexts(node.right)];
    case "TSAsExpression":
    case "TSSatisfiesExpression":
    case "ParenthesizedExpression":
      return possibleTexts(node.expression);
    default:
      return [];
  }
}

function readsAsInterfaceText(text) {
  const words = text.replaceAll("{}", " ").trim();
  if (!isTranslatableText(words)) return false;
  // Lower-case single words and class lists are code ("primary", "text-blue-700 dark:text-blue-300").
  return /^[A-Z][a-z]|[a-z]{2} [a-z]{2}|^[A-Z]{2,} [A-Z]/.test(words) && !/(?:^|\s)(?:dark:|text-|bg-|border-)/.test(words);
}

/** A local table that already holds every language: `{ en: {…}, ar: {…}, fr: {…} }`. */
function inLanguageTable(path) {
  return Boolean(
    path.findParent((parent) => {
      if (!parent.isObjectProperty() || !/^(?:en|ar|fr)$/.test(nameOf(parent.node.key))) return false;
      const languages = parent.parent.properties.map((property) => nameOf(property.key));
      return languages.includes("en") && languages.includes("ar");
    })
  );
}

/** Text shown by an expression inside JSX, not a value passed to a component or an event handler. */
const isShownInJsx = (path) => {
  const container = path.findParent((parent) => parent.isJSXExpressionContainer() || parent.isJSXAttribute());
  return Boolean(container?.isJSXExpressionContainer()) && !container.parentPath.isJSXAttribute() && !isProtectedJsx(path);
};

/** `status.replace(/_/g, " ")` or `key.replace(/([A-Z])/g, " $1")`: a stored code or field name shown as English words. */
function showsRawCode(path, name) {
  const [from, to] = path.node.arguments;
  return (
    /^replace(?:All)?$/.test(name) &&
    (((from?.value ?? from?.pattern) === "_" && to?.value === " ") ||
      (from?.pattern?.includes("[A-Z]") && / \$\d/.test(to?.value ?? "")))
  );
}

/** A memo that reads catalog text but does not depend on `t` or the language keeps the text it computed first. */
function keepsFirstLanguage(path, source) {
  const [compute, dependencies] = path.node.arguments;
  const textOf = (node) => (node ? source.slice(node.start, node.end) : "");
  return (
    dependencies?.type === "ArrayExpression" &&
    /\b[a-z]\w*Text\("/.test(textOf(compute)) &&
    !/\b(?:t|\w*[tT]|\w*[lL]anguage|translate\w*)\b/.test(textOf(dependencies))
  );
}

/** Locales or options that make a date read "26 Dec" in every language. */
function isEnglishDate(callee, args, usesDateFns) {
  const name = nameOf(callee.type === "MemberExpression" ? callee.property : callee);
  if (name === "format" && callee.type === "Identifier" && usesDateFns) {
    return args[1]?.type === "StringLiteral" && MONTH_OR_DAY_NAME.test(args[1].value);
  }
  if (!/^(?:toLocale(?:Date)?String|DateTimeFormat)$/.test(name) || args[1]?.type !== "ObjectExpression") return false;
  const named = args[1].properties.some(
    (property) => /^(?:month|weekday)$/.test(nameOf(property.key)) && /^(?:long|short)$/.test(property.value?.value)
  );
  return named && (/^(?:StringLiteral|ArrayExpression)$/.test(args[0].type) || args[0].name === "undefined");
}

const nameOf = (node) => (node?.type === "StringLiteral" ? node.value : (node?.name ?? ""));

/**
 * { line, text, place, inData } for every untranslated text in one client source file.
 * `inData` marks a label in an object, which the interface translator can still translate on screen.
 */
export function findInterfaceText(source, filename) {
  const found = new Map();
  const usesDateFns = /\bformat\b[^;]*from "date-fns"/.test(source);
  const catalogTexts = new Set(source.match(/\b[a-z]\w*Text\b(?=[^;]*from "@\/i18n\/catalog\/)/g));
  const add = (line, text, place, inData = false) => {
    const clean = text.replace(/\s+/g, " ").trim();
    const key = `${line}\0${clean}`;
    if (!found.has(key)) found.set(key, { line, text: clean, place, inData });
  };
  for (const { line, text, kind } of scanLiterals(source, filename)) add(line, text, kind);

  const addAll = (node, place, inData) => {
    for (const text of possibleTexts(node)) if (readsAsInterfaceText(text)) add(node.loc.start.line, text, place, inData);
  };
  traverse(parseSource(source, filename), {
    JSXExpressionContainer(path) {
      if (path.parentPath.isJSXAttribute() || isProtectedJsx(path)) return;
      addAll(path.node.expression, "screen text");
    },
    JSXAttribute(path) {
      const name = nameOf(path.node.name);
      if (!TEXT_NAME.test(name) || isProtectedJsx(path)) return;
      const value = path.node.value;
      addAll(value?.type === "JSXExpressionContainer" ? value.expression : value, name);
    },
    ArrayExpression(path) {
      if (!isShownInJsx(path) || COMPARISON.test(nameOf(path.parent.property))) return;
      for (const element of path.node.elements) if (element?.type === "StringLiteral") addAll(element, "list on screen", true);
    },
    AssignmentExpression(path) {
      // `cell.value = "Total"` in a workbook, `button.textContent = "Refresh"` on a page.
      const { left, right } = path.node;
      if (/^(?:value|textContent|innerText)$/.test(nameOf(left.property)) && nameOf(left.object) !== "style") addAll(right, "written text", true);
    },
    LogicalExpression(path) {
      const { operator, right } = path.node;
      if (operator !== "&&" && right.type === "StringLiteral" && /^[A-Z][a-z]+(?: |$)/.test(right.value))
        addAll(right, "fallback", true);
    },
    BinaryExpression(path) {
      // `value[0].toUpperCase() + value.slice(1)`: a stored code dressed as an English word.
      const { operator, left, right } = path.node;
      if (operator === "+" && nameOf(left.callee?.property) === "toUpperCase" && nameOf(right.callee?.property) === "slice" && path.findParent((parent) => parent.isJSXExpressionContainer()))
        add(path.node.loc.start.line, "stored code", "shown as a word; use codeLabel");
    },
    ConditionalExpression(path) {
      const [one, other] = [path.node.consequent.value, path.node.alternate.value];
      if (typeof one !== "string" || typeof other !== "string" || inLanguageTable(path)) return;
      // `count === 1 ? "order" : "orders"`: Arabic and French need their own plural forms.
      const [short, long] = one.length < other.length ? [one, other] : [other, one];
      if (/^[a-z ]*$/i.test(short) && (long === `${short}s` || long === `${short}es`)) add(path.node.loc.start.line, long, "English plural");
    },
    TemplateLiteral(path) {
      // A printed or sent document: the words between its HTML tags.
      const html = path.node.quasis.map((quasi) => quasi.value.cooked ?? "").join("{}");
      if (!/<\/?[a-z][^>]*>/i.test(html)) return;
      // A style or script block is matched whole, so its code is not read as words.
      const words = html.matchAll(/<(style|script)\b[\s\S]*?<\/\1(?=\s*>)|>([^<>]+)(?=<)/gi);
      for (const [, , text] of words) if (text && readsAsInterfaceText(text)) add(path.node.loc.start.line, text.trim(), "text in HTML");
    },
    ReturnStatement(path) {
      for (const text of possibleTexts(path.node.argument)) {
        if (RETURNED_SENTENCE.test(text.replaceAll("{}", " ").trim()) && readsAsInterfaceText(`${text} text`))
          add(path.node.loc.start.line, text, "returned text");
      }
    },
    ObjectProperty(path) {
      const name = nameOf(path.node.key);
      if (path.node.computed || !TEXT_NAME.test(name) || NOT_SHOWN.test(name) || inLanguageTable(path)) return;
      addAll(path.node.value, name, true);
    },
    NewExpression(path) {
      if (isEnglishDate(path.node.callee, path.node.arguments, usesDateFns)) add(path.node.loc.start.line, "English date", "date");
    },
    CallExpression(path) {
      const callee = path.node.callee;
      if (isEnglishDate(callee, path.node.arguments, usesDateFns)) add(path.node.loc.start.line, "English date", "date");
      // A call that is also given the Arabic, `copy("Save", "حفظ", "Enregistrer")`, is translated.
      const name = nameOf(callee.type === "MemberExpression" ? callee.property : callee);
      // A catalog text read while the file loads is English for good: the translation arrives later.
      if (/^[a-z]\w*Text$/.test(callee.name) && catalogTexts.has(callee.name) && !path.getFunctionParent())
        add(path.node.loc.start.line, `${callee.name}(${JSON.stringify(path.node.arguments[0]?.value)})`, "read at load");
      if (name === "useMemo" && keepsFirstLanguage(path, source))
        add(path.node.loc.start.line, "useMemo without t", "kept from the first language");
      if (showsRawCode(path, name)) add(path.node.loc.start.line, "stored code", "shown with spaces; use codeLabel");
      if (isShownInJsx(path) && !COMPARISON.test(name) && !path.node.arguments.some((argument) => ARABIC.test(argument.value))) {
        for (const argument of path.node.arguments)
          if (argument.type === "StringLiteral" && argument.value.includes(" ")) addAll(argument, "wrapped text", true);
      }
      if (MESSAGE_CALL.test(name)) addAll(path.node.arguments[0], `${name}()`);
    },
  });
  return [...found.values()].sort((left, right) => left.line - right.line);
}
