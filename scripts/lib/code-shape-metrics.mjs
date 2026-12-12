/**
 * code-shape-metrics.mjs
 *
 * Measures the shapes the 2026-12-09 system audit found behind the file-size
 * splits (artifacts/engineering/system-audit-20261209/audit-architecture.md A1/A2):
 *
 *   long-functions     functions longer than `functionLines` physical lines
 *                      (start of the function to its closing brace; nested
 *                      callbacks count toward their parent, as in ESLint's
 *                      max-lines-per-function).
 *   complex-functions  functions whose own cyclomatic complexity (nested
 *                      functions excluded) is above `cyclomatic`. Decisions:
 *                      if, for/for-in/for-of, while, do, catch, ?:, case,
 *                      &&, || and ??, the same set as the architecture census.
 *   jsx-props          JSX elements passing more than `jsxProps` attributes
 *                      (a {...spread} counts as one).
 *   hook-return-bags   hooks (functions named use[A-Z]...) returning an object
 *                      literal with more than `hookReturnKeys` properties (a
 *                      ...spread counts as one).
 *
 * measureShapeSource() returns, per metric, every offending item with its line
 * and measured size. It uses only the TypeScript parser (no type checker), so a
 * whole-repository scan takes seconds.
 */
import ts from "typescript";

const kind = ts.SyntaxKind;
const DECISIONS = new Set([
  kind.IfStatement,
  kind.ForStatement,
  kind.ForInStatement,
  kind.ForOfStatement,
  kind.WhileStatement,
  kind.DoStatement,
  kind.CatchClause,
  kind.ConditionalExpression,
  kind.CaseClause,
]);
const LOGICAL = new Set([kind.AmpersandAmpersandToken, kind.BarBarToken, kind.QuestionQuestionToken]);

export const SHAPE_METRICS = ["long-functions", "complex-functions", "jsx-props", "hook-return-bags"];

/** Default thresholds; the ratchet section of config/ratchets.json holds the enforced ones. */
export const DEFAULT_THRESHOLDS = { functionLines: 120, cyclomatic: 20, jsxProps: 15, hookReturnKeys: 25 };

const isFunction = (node) => ts.isFunctionLike(node) && !!node.body;
const HOOK_NAME = /^use[A-Z0-9]/;

function functionName(node) {
  if (node.name && ts.isIdentifier(node.name)) return node.name.text;
  const parent = node.parent;
  if (parent && (ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent)) && ts.isIdentifier(parent.name)) {
    return parent.name.text;
  }
  // const useX = memo(function () {}) / useCallback(() => {}) wrappers keep the variable's name.
  if (parent && ts.isCallExpression(parent) && parent.parent && ts.isVariableDeclaration(parent.parent)) {
    const name = parent.parent.name;
    if (ts.isIdentifier(name)) return name.text;
  }
  return "<anonymous>";
}

function ownCyclomatic(fn) {
  let cyclomatic = 1;
  const walk = (node) => {
    if (node !== fn.body && isFunction(node)) return;
    if (DECISIONS.has(node.kind)) cyclomatic += 1;
    else if (ts.isBinaryExpression(node) && LOGICAL.has(node.operatorToken.kind)) cyclomatic += 1;
    ts.forEachChild(node, walk);
  };
  walk(fn.body);
  return cyclomatic;
}

function unwrapExpression(expression) {
  let current = expression;
  while (
    current &&
    (ts.isParenthesizedExpression(current) ||
      ts.isAsExpression(current) ||
      ts.isSatisfiesExpression(current) ||
      ts.isTypeAssertionExpression(current))
  ) {
    current = current.expression;
  }
  return current;
}

/** Largest object literal the function returns from its own body (nested functions excluded). */
function largestReturnedObject(fn) {
  let largest = 0;
  const consider = (expression) => {
    const value = unwrapExpression(expression);
    if (value && ts.isObjectLiteralExpression(value)) largest = Math.max(largest, value.properties.length);
  };
  if (!ts.isBlock(fn.body)) {
    consider(fn.body);
    return largest;
  }
  const walk = (node) => {
    if (isFunction(node)) return;
    if (ts.isReturnStatement(node) && node.expression) consider(node.expression);
    ts.forEachChild(node, walk);
  };
  ts.forEachChild(fn.body, walk);
  return largest;
}

export function scriptKindFor(file) {
  if (file.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (file.endsWith(".jsx")) return ts.ScriptKind.JSX;
  if (/\.[cm]?js$/.test(file)) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

/**
 * Every item in `text` above a threshold, per metric:
 * { "long-functions": [{ name, line, size }], ... }.
 */
export function measureShapeSource(file, text, thresholds = DEFAULT_THRESHOLDS) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKindFor(file));
  const lineOf = (node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const found = Object.fromEntries(SHAPE_METRICS.map((metric) => [metric, []]));
  const walk = (node) => {
    if (isFunction(node)) {
      const name = functionName(node);
      const line = lineOf(node);
      const lines = source.getLineAndCharacterOfPosition(node.end).line + 1 - line + 1;
      if (lines > thresholds.functionLines) found["long-functions"].push({ name, line, size: lines });
      const cyclomatic = ownCyclomatic(node);
      if (cyclomatic > thresholds.cyclomatic) found["complex-functions"].push({ name, line, size: cyclomatic });
      if (HOOK_NAME.test(name)) {
        const keys = largestReturnedObject(node);
        if (keys > thresholds.hookReturnKeys) found["hook-return-bags"].push({ name, line, size: keys });
      }
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const props = node.attributes.properties.length;
      if (props > thresholds.jsxProps) {
        found["jsx-props"].push({ name: node.tagName.getText(source), line: lineOf(node), size: props });
      }
    }
    ts.forEachChild(node, walk);
  };
  walk(source);
  return found;
}

/** Collapses a file's items to the per-file ratchet entry: how many items, and the largest. */
export function summarize(items) {
  if (items.length === 0) return null;
  return { count: items.length, max: Math.max(...items.map((item) => item.size)) };
}
