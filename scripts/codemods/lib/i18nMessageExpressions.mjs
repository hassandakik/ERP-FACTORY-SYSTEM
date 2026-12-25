/**
 * Turns expressions that build interface text into catalog messages for
 * scripts/codemods/i18n-literals-to-keys.mjs: `n === 1 ? "" : "s"` becomes a
 * plural message, the branches of `a ? "Open" : "Closed"` / `error || "Failed"`
 * become keys, and template literals become one message with parameters.
 *
 * A builder returns null when the text cannot be moved safely (a word glued to
 * a fragment that is not a plural); the literal then stays as it is.
 */
import { isTranslatableText } from "./i18nLiteralScan.mjs";
import { isSimpleExpression, paramName } from "./i18nCodemodHelpers.mjs";

const UNWRAP = new Set(["TSNonNullExpression", "TSAsExpression", "ParenthesizedExpression"]);
const unwrap = (node) => (UNWRAP.has(node.type) ? unwrap(node.expression) : node);

export const trimSpace = (text) => text.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "");
export const visibleText = (message) => message.replace(/\{\w+\}/g, " ");

/** `X === 1 ? "one" : "many"` (or !==) with literal branches, as { subject, one, other }. */
export function pluralChoice(expression) {
  const node = unwrap(expression);
  if (node.type !== "ConditionalExpression") return null;
  const { test } = node;
  if (test.type !== "BinaryExpression" || !["===", "==", "!==", "!="].includes(test.operator)) return null;
  if (test.right.type !== "NumericLiteral" || test.right.value !== 1) return null;
  if (node.consequent.type !== "StringLiteral" || node.alternate.type !== "StringLiteral") return null;
  if (!isSimpleExpression(test.left)) return null;
  const equal = test.operator.startsWith("=");
  const [one, other] = equal ? [node.consequent, node.alternate] : [node.alternate, node.consequent];
  return { subject: test.left, one: one.value, other: other.value };
}

function containsNode(node, predicate) {
  if (!node || typeof node.type !== "string") return false;
  if (predicate(node)) return true;
  for (const [key, value] of Object.entries(node)) {
    if (key === "loc" || key === "extra" || key.endsWith("Comments")) continue;
    if (Array.isArray(value)) {
      if (value.some((item) => containsNode(item, predicate))) return true;
    } else if (value && typeof value === "object" && containsNode(value, predicate)) return true;
  }
  return false;
}

/** Expressions that hold markup or callbacks stay outside a message. */
export const isValueExpression = (node) =>
  node.type !== "JSXEmptyExpression" &&
  !containsNode(node, (inner) => /^JSX|FunctionExpression$|^AwaitExpression$/.test(inner.type));

/** String and template literals an expression can evaluate to. */
export function textLeaves(expression) {
  const node = unwrap(expression);
  if (node.type === "StringLiteral" || node.type === "TemplateLiteral") return [node];
  if (node.type === "ConditionalExpression") return [...textLeaves(node.consequent), ...textLeaves(node.alternate)];
  if (node.type === "LogicalExpression") {
    const right = textLeaves(node.right);
    return node.operator === "&&" ? right : [...textLeaves(node.left), ...right];
  }
  return [];
}

const literalOf = (node) =>
  node.type === "StringLiteral" ? node.value : node.quasis.map((quasi) => quasi.value.cooked ?? "").join(" ");

/**
 * Builds messages from the pieces of a sentence. `pieces` holds { text } for
 * fixed text and { node, source } for values; `rich` keeps parameter values as
 * they are (JSX), otherwise they are stringified the way a template does.
 */
export function buildMessage(pieces, { rich, keepNull = true }) {
  const plurals = pieces.map((piece) => (piece.node ? pluralChoice(piece.node) : null));
  const subjects = new Set(plurals.filter(Boolean).map((plural) => plural.subject.name ?? JSON.stringify(shape(plural.subject))));
  if (subjects.size > 1) return null;
  const plural = plurals.find(Boolean);
  const used = new Set(plural ? ["count"] : []);
  const params = [];
  const named = new Map();
  const forms = { one: "", other: "" };
  let countSource = null;
  if (plural) {
    const subject = pieces.find((piece, index) => plurals[index]).subjectSource;
    countSource = /\.(length|size)$/.test(subject) ? subject : `Number(${subject})`;
    params.push(`count: ${countSource}`);
  }
  for (const [index, piece] of pieces.entries()) {
    if (piece.text !== undefined) {
      if (/[{}]/.test(piece.text)) return null;
      forms.one += piece.text;
      forms.other += piece.text;
      continue;
    }
    if (plurals[index]) {
      forms.one += plurals[index].one;
      forms.other += plurals[index].other;
      continue;
    }
    let name = named.get(piece.source);
    if (!name && rich && piece.source === countSource) name = "count";
    if (!name) {
      name = paramName(piece.node, used);
      const value = rich ? piece.source : keepNull ? `String(${piece.source})` : `String(${piece.source} ?? "")`;
      params.push(value === name ? name : `${name}: ${value}`);
    }
    named.set(piece.source, name);
    forms.one += `{${name}}`;
    forms.other += `{${name}}`;
  }
  return {
    text: forms.other,
    one: plural ? forms.one : null,
    params: params.length ? `{ ${params.join(", ")} }` : null,
  };
}

function shape(node) {
  if (Array.isArray(node)) return node.map(shape);
  if (!node || typeof node !== "object") return node;
  return Object.fromEntries(
    Object.entries(node)
      .filter(([key]) => !["loc", "start", "end", "extra", "leadingComments", "trailingComments"].includes(key))
      .map(([key, value]) => [key, shape(value)])
  );
}

/** Is a letter written directly against this side of a value? */
const gluedBefore = (text) => /[A-Za-z]$/.test(text ?? "");
const gluedAfter = (text) => /^[A-Za-z]/.test(text ?? "");

/**
 * Rewrites the literals an expression can evaluate to. `emit(message)` returns
 * the call for one message. Returns the new source, or null when a literal is a
 * word fragment ("s", "ies") that only makes sense glued to its neighbour.
 */
export function translateLeaves(expression, { source, before, after, emit }) {
  let output = source.slice(expression.start, expression.end);
  const edits = [];
  for (const leaf of textLeaves(expression)) {
    const value = literalOf(leaf);
    if (!isTranslatableText(value)) {
      if (/[A-Za-z]/.test(value) && (gluedBefore(before) || gluedAfter(after))) return null;
      continue;
    }
    if ((gluedBefore(before) && /^[a-z]/.test(value)) || (gluedAfter(after) && /[a-z]$/.test(value))) return null;
    const message = leafMessage(leaf, source, emit);
    if (!message) continue;
    const replacement = emit(message.body);
    if (!replacement) continue;
    edits.push({
      start: leaf.start - expression.start,
      end: leaf.end - expression.start,
      text: message.lead || message.trail ? `\`${message.lead}\${${replacement}}${message.trail}\`` : replacement,
    });
  }
  for (const edit of edits.reverse()) output = output.slice(0, edit.start) + edit.text + output.slice(edit.end);
  return { source: output, changed: edits.length > 0 };
}

/** One literal as { lead, body, trail }: edge spaces stay outside the message. */
export function leafMessage(leaf, source, emit) {
  let body;
  if (leaf.type === "StringLiteral") {
    if (/[{}]/.test(leaf.value)) return null;
    body = { text: leaf.value, one: null, params: null };
  } else {
    body = templateMessage(leaf, source, emit);
  }
  if (!body || !isTranslatableText(visibleText(body.text))) return null;
  const trimmed = trimSpace(body.text);
  const lead = body.text.slice(0, body.text.indexOf(trimmed));
  const trail = body.text.slice(lead.length + trimmed.length);
  if (/[^ ]/.test(lead + trail)) return null;
  return { lead, trail, body: { ...body, text: trimmed, one: body.one === null ? null : trimSpace(body.one) } };
}

function templateMessage(node, source, emit) {
  const pieces = [];
  for (const [index, quasi] of node.quasis.entries()) {
    const { cooked } = quasi.value;
    if (cooked == null) return null;
    pieces.push({ text: cooked });
    const expression = node.expressions[index];
    if (!expression) continue;
    const piece = valuePiece(expression, {
      source,
      before: cooked,
      after: node.quasis[index + 1].value.cooked,
      emit,
    });
    if (!piece) return null;
    pieces.push(piece);
  }
  return buildMessage(pieces, { rich: false });
}

/** An expression inside a sentence, with its own literals already translated. */
export function valuePiece(expression, { source, before, after, emit }) {
  if (!isValueExpression(expression)) return null;
  const plural = pluralChoice(expression);
  if (plural) {
    return { node: expression, subjectSource: source.slice(plural.subject.start, plural.subject.end) };
  }
  const translated = translateLeaves(expression, { source, before, after, emit });
  return translated && { node: expression, source: translated.source };
}

/** Does this element still hold literals an earlier pass should move first? */
export function hasRawText(elementPath) {
  let found = false;
  elementPath.traverse({
    JSXText(inner) {
      if (isTranslatableText(inner.node.value)) found = true;
    },
  });
  return found;
}
