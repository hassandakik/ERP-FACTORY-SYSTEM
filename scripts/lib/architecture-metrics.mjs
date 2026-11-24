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
  return { name: functionName(node, source), start, end, lines: end - start + 1, parameters: node.parameters.length, cyclomatic, cognitiveEstimate, maxNesting };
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
      addImport(node, node.moduleSpecifier, node.isTypeOnly || node.importClause?.isTypeOnly ? "type" : "static");
    }
    if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) addImport(node, node.moduleReference.expression, node.isTypeOnly ? "type" : "static");
    if (ts.isCallExpression(node) && (node.expression.kind === kind.ImportKeyword || ts.isIdentifier(node.expression) && node.expression.text === "require")) addImport(node, node.arguments[0], "dynamic");
    if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) classes.push({ name: node.name?.text ?? "<anonymous>", members: node.members.length, lines: countPhysicalLines(node.getText(source)) });
    if (isFunction(node)) {
      const metrics = measureFunction(node, source);
      functions.push(metrics);
      if (metrics.lines >= 12) {
        // AST leaves avoid comment/whitespace differences and keep literals intact.
        const tokens = [];
        function leaves(child) {
          const children = child.getChildren(source);
          if (!children.length) { if (child.kind !== kind.EndOfFileToken) tokens.push([child.kind, child.getText(source)]); }
          else children.forEach(leaves);
        }
        leaves(node.body);
        const exact = hash(JSON.stringify(tokens));
        const shape = hash(JSON.stringify(tokens.map(([k, value]) => [k, k === kind.Identifier ? "<id>" : value])));
        cloneCandidates.push({ name: metrics.name, line: metrics.start, exact, shape });
      }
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
