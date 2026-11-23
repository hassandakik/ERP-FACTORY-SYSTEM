import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import ts from "typescript";

/**
 * Branch-only merge diagnostic. Transplant solely the exact validation middleware
 * and its prerequisite schema/import declarations from HEAD into a main-preserving
 * candidate. Never transplant or rewrite an Express handler, ledger write, SQL,
 * amount calculation, or business implementation.
 */
const cmd = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }).trim();
const base = cmd("merge-base", "HEAD", "origin/main");
const sourcePaths = cmd("diff", "--name-only", base, "HEAD", "--", "server/routes", "server/edge", "server/offline")
  .split("\n").filter(p => /\.(ts|tsx|mts)$/.test(p) && fs.existsSync(p));
const methods = new Set(["post", "put", "patch", "delete"]);
const branchTexts = new Map();

function parseFile(file, body) {
  return ts.createSourceFile(file, body, ts.ScriptTarget.Latest, true, file.endsWith("tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}
function routeCalls(sf) {
  const matches = new Map();
  const visit = node => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text.toLowerCase();
      const p = node.arguments[0];
      if (methods.has(method) && p && (ts.isStringLiteral(p) || ts.isNoSubstitutionTemplateLiteral(p))) {
        const key = method + " " + p.text;
        if (!matches.has(key)) matches.set(key, []);
        matches.get(key).push(node);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return matches;
}
const getValidator = c => [...c.arguments].find(a => ts.isCallExpression(a) && a.expression.getText().trim() === "validateRequest");
const identifierNames = node => {
  const s = new Set();
  const visit = n => { if (ts.isIdentifier(n)) s.add(n.text); ts.forEachChild(n, visit); };
  visit(node);
  return s;
};
function topLevelBindings(sf) {
  const bindings = new Map();
  for (const statement of sf.statements) {
    if (ts.isImportDeclaration(statement)) {
      const c = statement.importClause;
      if (c?.name) bindings.set(c.name.text, { kind: "import", statement, member: null });
      if (c?.namedBindings) {
        if (ts.isNamespaceImport(c.namedBindings)) bindings.set(c.namedBindings.name.text, { kind: "import", statement, member: c.namedBindings });
        else for (const m of c.namedBindings.elements) bindings.set(m.name.text, { kind: "import", statement, member: m });
      }
    } else if (ts.isVariableStatement(statement)) {
      for (const d of statement.declarationList.declarations) {
        if (ts.isIdentifier(d.name)) bindings.set(d.name.text, { kind: "variable", statement, member: d });
      }
    } else if (ts.isFunctionDeclaration(statement) && statement.name) {
      bindings.set(statement.name.text, { kind: "other", statement, member: statement });
    } else if ((ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement) || ts.isEnumDeclaration(statement) || ts.isClassDeclaration(statement)) && statement.name) {
      bindings.set(statement.name.text, { kind: "other", statement, member: statement });
    }
  }
  return bindings;
}
function requiredDeclarations(neededValidators, originalSF, currentSF) {
  const original = topLevelBindings(originalSF);
  const present = topLevelBindings(currentSF);
  const needed = new Set();
  const queue = [];
  for (const n of neededValidators) for (const name of identifierNames(n)) queue.push(name);
  while (queue.length) {
    const name = queue.shift();
    if (needed.has(name) || present.has(name) || !original.has(name)) continue;
    needed.add(name);
    const entry = original.get(name);
    if (entry.kind !== "import") {
      for (const dependency of identifierNames(entry.member)) {
        if (dependency !== name && !needed.has(dependency)) queue.push(dependency);
      }
    }
  }
  const inserts = [];
  for (const st of originalSF.statements) {
    if (ts.isImportDeclaration(st)) {
      const c = st.importClause;
      if (!c) continue;
      const clauseNeeds = [];
      if (c.name && needed.has(c.name.text)) clauseNeeds.push(c.name.text);
      const members = [];
      if (c.namedBindings) {
        if (ts.isNamedImports(c.namedBindings)) {
          for (const imp of c.namedBindings.elements) if (needed.has(imp.name.text)) members.push(imp.getText(originalSF));
        } else if (needed.has(c.namedBindings.name.text)) {
          clauseNeeds.push("* as " + c.namedBindings.name.text);
        }
      }
      if (!clauseNeeds.length && !members.length) continue;
      const mod = st.moduleSpecifier.getText(originalSF);
      const typePrefix = c.isTypeOnly ? "type " : "";
      const parts = [...clauseNeeds, ...(members.length ? ["{ " + members.join(", ") + " }"] : [])];
      inserts.push("import " + typePrefix + parts.join(", ") + " from " + mod + ";");
    } else if (ts.isVariableStatement(st)) {
      const vars = st.declarationList.declarations.filter(d => ts.isIdentifier(d.name) && needed.has(d.name.text));
      if (vars.length) {
        const prefix = (st.declarationList.flags & ts.NodeFlags.Const) ? "const" : (st.declarationList.flags & ts.NodeFlags.Let) ? "let" : "var";
        inserts.push(prefix + " " + vars.map(d => d.getText(originalSF)).join(", ") + ";");
      }
    } else if ((ts.isFunctionDeclaration(st) || ts.isTypeAliasDeclaration(st) || ts.isInterfaceDeclaration(st) || ts.isEnumDeclaration(st) || ts.isClassDeclaration(st)) && st.name && needed.has(st.name.text)) {
      inserts.push(st.getText(originalSF));
    }
  }
  return inserts;
}
let touchedFiles = 0, guardsAdded = 0, unmatched = 0;
const sampleUnmatched = [];
for (const file of sourcePaths) {
  let branchText;
  try { branchText = execFileSync("git", ["show", "HEAD:" + file], { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 }); }
  catch { continue; }
  const currentText = fs.readFileSync(file, "utf8");
  const originalSF = parseFile(file, branchText);
  const currentSF = parseFile(file, currentText);
  const originalRoutes = routeCalls(originalSF);
  const currentRoutes = routeCalls(currentSF);
  const edits = [], transplanted = [];
  for (const [key, calls] of originalRoutes) {
    const targets = currentRoutes.get(key) ?? [];
    if (!targets.length) continue;
    if (calls.length !== targets.length) {
      if (calls.some(getValidator) && targets.some(c => !getValidator(c))) {
        unmatched++; if (sampleUnmatched.length < 25) sampleUnmatched.push(file + ": " + key + " (differing registration counts)");
      }
      continue;
    }
    for (let i=0; i<calls.length; i++) {
      const validation = getValidator(calls[i]);
      if (!validation || getValidator(targets[i])) continue;
      const last = targets[i].arguments.at(-1);
      if (!last || targets[i].arguments.length < 2) continue;
      const before = last.getStart(currentSF);
      const lineStart = currentText.lastIndexOf("\n", before-1) + 1;
      const spaces = currentText.slice(lineStart, before);
      const sep = /^\s*$/.test(spaces) ? ",\n" + spaces : ", ";
      edits.push({ at: before, text: validation.getText(originalSF) + sep });
      transplanted.push(validation);
      guardsAdded++;
    }
  }
  if (!edits.length) continue;
  const extra = requiredDeclarations(transplanted, originalSF, currentSF);
  if (extra.length) {
    const existingImports = currentSF.statements.filter(ts.isImportDeclaration);
    const at = existingImports.length ? existingImports.at(-1).getEnd() : 0;
    edits.push({ at, text: "\n" + extra.join("\n") + "\n" });
  }
  let updated = currentText;
  edits.sort((a,b)=>b.at - a.at);
  for (const edit of edits) updated = updated.slice(0,edit.at) + edit.text + updated.slice(edit.at);
  fs.writeFileSync(file, updated);
  touchedFiles++;
  console.log("VALIDATOR_TRANSPLANTED", file, transplanted.length, "injected declarations", extra.length);
}
console.log("TRANSPLANT_TOTAL", JSON.stringify({ touchedFiles, guardsAdded, unmatched, sampleUnmatched }));
