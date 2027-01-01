/**
 * Finds dollar amounts written by hand: a text ending in "$" (or "$ ") joined straight to a value.
 *
 *   `$${n}`   "$" + money(n)   `$ ${formatFixed(n)}`   JSX `$ {money(n)}`   JSX `$ <b>{n}</b>`
 *
 * The "$" may also arrive through a condition or a constant of the same file, such as
 * `const prefix = code === "USD" ? "$" : code` followed by `${prefix}${n}`.
 * A "$" on its own (an input's prefix, a heading) has no value after it and is not counted.
 */
import ts from "typescript";

// "$A$" before a row number is an Excel cell reference ($A$5), not money.
const DOLLAR_AT_END = /(?<!\$[A-Z]{1,3})\$\s*$/;
const FALLBACK_OPERATORS = new Set([ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken]);

const isText = (node) => ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node);
const isPlus = (node) => ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken;

/** Initialisers of the file's constants, by name. A name declared twice keeps every initialiser. */
function constantsOf(file) {
  const constants = new Map();
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      constants.set(node.name.text, [...(constants.get(node.name.text) ?? []), node.initializer]);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return constants;
}

/** True when the expression can be a text that ends in "$". */
function endsInDollar(node, constants, seen = new Set()) {
  const check = (next) => endsInDollar(next, constants, seen);
  if (isText(node)) return DOLLAR_AT_END.test(node.text);
  if (ts.isTemplateExpression(node)) return DOLLAR_AT_END.test(node.templateSpans.at(-1).literal.text);
  if (ts.isParenthesizedExpression(node)) return check(node.expression);
  if (ts.isConditionalExpression(node)) return check(node.whenTrue) || check(node.whenFalse);
  if (isPlus(node)) return check(node.right);
  if (ts.isBinaryExpression(node) && FALLBACK_OPERATORS.has(node.operatorToken.kind)) {
    return check(node.left) || check(node.right);
  }
  if (ts.isIdentifier(node) && !seen.has(node.text)) {
    seen.add(node.text);
    return (constants.get(node.text) ?? []).some(check);
  }
  return false;
}

/** The parts of a joined text in order: `"a" + (b + c)` gives "a", b, c. */
function flattenPlus(node) {
  if (isPlus(node)) return [...flattenPlus(node.left), ...flattenPlus(node.right)];
  if (ts.isParenthesizedExpression(node) && isPlus(node.expression)) return flattenPlus(node.expression);
  return [node];
}

/** A template as a list of texts (strings) and expressions (nodes), without the empty texts. */
function templateParts(node) {
  const parts = [node.head.text];
  for (const span of node.templateSpans) parts.push(span.expression, span.literal.text);
  return parts.filter((part) => part !== "");
}

/** JSX drops the line break and indentation between two children. */
const jsxText = (text) => (/^\s*\n\s*$/.test(text) ? "" : text.replace(/^\s*\n\s*/, "").replace(/\s*\n\s*$/, ""));

/** JSX children as texts and expressions. An element such as <strong> counts through its first child. */
function jsxParts(children) {
  const parts = [];
  for (const child of children) {
    if (ts.isJsxText(child)) {
      const text = jsxText(child.text);
      if (text !== "") parts.push(text);
    } else if (ts.isJsxExpression(child)) {
      if (child.expression) parts.push(child.expression);
    } else if (ts.isJsxElement(child)) {
      const [first] = jsxParts(child.children);
      parts.push(isValue(first) ? first : child);
    } else {
      parts.push(child);
    }
  }
  return parts;
}

function isValue(part) {
  if (part === undefined || typeof part === "string" || isText(part)) return false;
  return !ts.isJsxElement(part) && !ts.isJsxSelfClosingElement(part) && !ts.isJsxFragment(part);
}

function countJoins(parts, constants) {
  let hits = 0;
  parts.forEach((part, index) => {
    const dollar = typeof part === "string" ? DOLLAR_AT_END.test(part) : endsInDollar(part, constants);
    if (!dollar) return;
    // `${symbol} ${amount}`: only a blank may stand between the sign and its amount.
    const following = parts[index + 1];
    const skipsBlank = typeof following === "string" && following.trim() === "";
    if (isValue(parts[index + (skipsBlank ? 2 : 1)])) hits += 1;
  });
  return hits;
}

/** The line of each hand-written dollar amount in one source file. */
export function findHandBuiltUsd(source, relativePath) {
  if (!source.includes("$")) return [];
  const kind = /\.[jt]sx$/.test(relativePath) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(relativePath, source, ts.ScriptTarget.Latest, true, kind);
  const constants = constantsOf(file);
  const lines = [];
  const record = (node, parts) => {
    const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
    for (let hit = countJoins(parts, constants); hit > 0; hit -= 1) lines.push(line);
  };
  const visit = (node) => {
    if (ts.isTemplateExpression(node)) record(node, templateParts(node));
    else if (isPlus(node) && !isPlus(node.parent)) record(node, flattenPlus(node));
    else if (ts.isJsxElement(node) || ts.isJsxFragment(node)) record(node, jsxParts(node.children));
    ts.forEachChild(node, visit);
  };
  visit(file);
  return lines;
}
