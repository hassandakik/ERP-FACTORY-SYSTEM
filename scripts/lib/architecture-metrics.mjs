import ts from "typescript";
import { createHash } from "node:crypto";
import { countPhysicalLines } from "../audit-file-lines.mjs";

const hash = (value) => createHash("sha256").update(value).digest("hex");
const kind = ts.SyntaxKind;
const decisions = new Set([kind.IfStatement, kind.ForStatement, kind.ForInStatement, kind.ForOfStatement, kind.WhileStatement, kind.DoStatement, kind.CatchClause, kind.ConditionalExpression, kind.CaseClause]);
const nesting = new Set([...decisions, kind.SwitchStatement]);
const logical = new Set([kind.AmpersandAmpersandToken, kind.BarBarToken, kind.QuestionQuestionToken]);
const isFunction = (node) => ts.isFunctionLike(node) && !!node.body;

function functionName(node, source) {
  return node.name?.getText(source) ?? node.parent?.name?.getText(source) ?? (ts.isArrowFunction(node) ? "<arrow>" : "<anonymous>");
}

// Leaf tokens of a function body. Comments and whitespace are trivia, so a
// Prettier reflow or a moved function keeps the same token stream.
function bodyTokens(node, source) {
  const tokens = [];
  function leaves(child) {
    const children = child.getChildren(source);
    if (!children.length) {
      if (child.kind !== kind.EndOfFileToken) tokens.push([child.kind, child.getText(source)]);
    } else children.forEach(leaves);
  }
  leaves(node.body);
  return tokens;
}

// Punctuation Prettier adds or removes when it rewraps a line (trailing
// commas, semicolons, arrow-parameter parentheses). It never changes a
// function's branching, nesting or parameters.
const layoutPunctuation = new Set([kind.CommaToken, kind.SemicolonToken, kind.OpenParenToken, kind.CloseParenToken]);

// Identifier-normalized body hash. It identifies a function across files,
// renames and reformatting, so the debt ratchet can tell moved code from new
// code. Exact clone detection keeps using the full token stream.
function shapeHash(tokens) {
  return hash(
    JSON.stringify(
      withoutJsxSpacers(tokens)
        .filter(([k]) => !layoutPunctuation.has(k))
        .map(([k, value]) => [k, k === kind.Identifier ? "<id>" : jsxLayoutText(k, value)])
        .filter(([k, value]) => k !== kind.JsxText || value !== "")
    )
  );
}

// Prettier rewraps JSX too: it moves text onto new indented lines and keeps a
// space it would otherwise drop as {" "}. Neither changes what renders or how
// the function branches, so JSX text is compared with its whitespace collapsed
// and a whitespace-only {" "} expression is dropped.
function jsxLayoutText(k, value) {
  return k === kind.JsxText ? value.replace(/\s+/g, " ").trim() : value;
}

function withoutJsxSpacers(tokens) {
  const result = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const next = tokens[i + 1];
    const close = tokens[i + 2];
    const spacer =
      tokens[i][0] === kind.OpenBraceToken &&
      next?.[0] === kind.StringLiteral &&
      /^(["'])\s+\1$/.test(next[1]) &&
      close?.[0] === kind.CloseBraceToken;
    if (spacer) i += 2;
    else result.push(tokens[i]);
  }
  return result;
}

function isTypeOnlyImport(node) {
  if (node.isTypeOnly || node.importClause?.isTypeOnly) return true;
  const clause = ts.isImportDeclaration(node) ? node.importClause : null;
  if (ts.isExportDeclaration(node)) {
    const elements = node.exportClause && ts.isNamedExports(node.exportClause) ? node.exportClause.elements : null;
    return !!elements?.length && elements.every((e) => e.isTypeOnly);
  }
  if (!clause || clause.name) return false;
  const bindings = clause.namedBindings;
  // `import { type A, type B } from "x"` is elided by esbuild and tsc alike.
  return !!bindings && ts.isNamedImports(bindings) && bindings.elements.length > 0 && bindings.elements.every((e) => e.isTypeOnly);
}

function measureFunction(node, source) {
  const start = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const end = source.getLineAndCharacterOfPosition(node.end).line + 1;
  let cyclomatic = 1, cognitiveEstimate = 0, maxNesting = 0;
  function walk(child, depth) {
    if (child !== node && isFunction(child)) return;
    const decision = decisions.has(child.kind);
    const boolean = ts.isBinaryExpression(child) && logical.has(child.operatorToken.kind);
    if (decision || boolean) cyclomatic++;
    if (decision) cognitiveEstimate += 1 + depth;
    if (boolean) cognitiveEstimate++;
    const next = depth + Number(nesting.has(child.kind));
    maxNesting = Math.max(maxNesting, next);
    ts.forEachChild(child, (item) => walk(item, next));
  }
  walk(node.body, 0);
  const tokens = bodyTokens(node, source);
  return { name: functionName(node, source), start, end, lines: end - start + 1, parameters: node.parameters.length, cyclomatic, cognitiveEstimate, maxNesting, shape: shapeHash(tokens), tokens };
}

export function measureSource(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const functions = [], imports = [], classes = [], cloneCandidates = [], logicalLineSet = new Set();
  const dynamicUnknown = [];
  function addImport(node, expression, type) {
    if (expression && ts.isStringLiteralLike(expression)) imports.push({ specifier: expression.text, type, line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1 });
    else dynamicUnknown.push(source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1);
  }
  function walk(node) {
    if (ts.isStatement(node) || ts.isClassElement(node) || ts.isTypeElement(node)) logicalLineSet.add(source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1);
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) && node.moduleSpecifier) {
      addImport(node, node.moduleSpecifier, isTypeOnlyImport(node) ? "type" : "static");
    }
    if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) addImport(node, node.moduleReference.expression, node.isTypeOnly ? "type" : "static");
    if (ts.isCallExpression(node) && (node.expression.kind === kind.ImportKeyword || ts.isIdentifier(node.expression) && node.expression.text === "require")) addImport(node, node.arguments[0], "dynamic");
    if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) classes.push({ name: node.name?.text ?? "<anonymous>", members: node.members.length, lines: countPhysicalLines(node.getText(source)) });
    if (isFunction(node)) {
      const { tokens, ...metrics } = measureFunction(node, source);
      functions.push(metrics);
      // AST leaves avoid comment/whitespace differences and keep literals intact.
      if (metrics.lines >= 12) cloneCandidates.push({ name: metrics.name, line: metrics.start, exact: hash(JSON.stringify(tokens)), shape: metrics.shape });
    }
    ts.forEachChild(node, walk);
  }
  walk(source);
  return { functions, imports, classes, cloneCandidates, logicalStatementLines: logicalLineSet.size, dynamicUnknown, parseErrors: (source.parseDiagnostics ?? []).map((d) => ({ code: d.code, start: d.start })) };
}

export function findCycles(nodes, edges) {
  // Iterative Kosaraju avoids overflowing JS call stacks on long dependency chains.
  const adjacency = new Map(nodes.map((n) => [n, []]));
  const reverse = new Map(nodes.map((n) => [n, []]));
  for (const [a, b] of edges) {
    if (!adjacency.has(a) || !adjacency.has(b)) continue;
    adjacency.get(a).push(b); reverse.get(b).push(a);
  }
  const seen = new Set(), order = [];
  for (const root of nodes) {
    if (seen.has(root)) continue;
    seen.add(root);
    const stack = [[root, 0]];
    while (stack.length) {
      const top = stack.at(-1), next = adjacency.get(top[0]);
      if (top[1] < next.length) {
        const child = next[top[1]++];
        if (!seen.has(child)) { seen.add(child); stack.push([child, 0]); }
      } else { order.push(top[0]); stack.pop(); }
    }
  }
  seen.clear();
  const cycles = [];
  for (const root of order.reverse()) {
    if (seen.has(root)) continue;
    const group = [], stack = [root]; seen.add(root);
    while (stack.length) {
      const node = stack.pop(); group.push(node);
      for (const child of reverse.get(node)) if (!seen.has(child)) { seen.add(child); stack.push(child); }
    }
    if (group.length > 1 || adjacency.get(root).includes(root)) cycles.push(group.sort());
  }
  return cycles.sort((a, b) => b.length - a.length || a[0].localeCompare(b[0]));
}
