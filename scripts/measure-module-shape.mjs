#!/usr/bin/env node
/**
 * measure-module-shape.mjs
 *
 * Before/after numbers for one feature module, used by
 * docs/engineering/module-recomposition.md. For the given files it reports:
 *
 *   files            application files in the module
 *   lines            total lines
 *   maxHookReturn    the largest object literal a use*() hook returns,
 *                    counting nested literals too ({ dialogProps: { ...35 } } is 35)
 *   crossFileProps   attributes on JSX elements whose component is imported
 *                    from another file of the module (a spread counts as 1)
 *   maxElementProps  the most attributes on one such element
 *   propInterfaceMax the most members in an exported/declared *Props interface
 *
 * Usage:
 *   node scripts/measure-module-shape.mjs [--ref <git-ref>] <dir-or-file>...
 * With --ref the files are read from that commit (directories are listed there).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

import { scriptKindFor } from "./lib/code-shape-metrics.mjs";

const args = process.argv.slice(2);
let ref = null;
const targets = [];
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--ref") ref = args[++i];
  else targets.push(args[i]);
}

const SOURCE = /\.(ts|tsx)$/;
const TEST = /\.(test|spec)\.[jt]sx?$/;

function listFiles(target) {
  if (ref) {
    const out = execFileSync("git", ["ls-tree", "-r", "--name-only", ref, "--", target], { encoding: "utf8" });
    return out.split("\n").filter(Boolean);
  }
  if (!fs.existsSync(target)) return [];
  if (fs.statSync(target).isFile()) return [target];
  return fs
    .readdirSync(target, { recursive: true })
    .map((entry) => path.posix.join(target, String(entry).split(path.sep).join("/")))
    .filter((file) => fs.statSync(file).isFile());
}

function read(file) {
  return ref ? execFileSync("git", ["show", `${ref}:${file}`], { encoding: "utf8" }) : fs.readFileSync(file, "utf8");
}

const files = [...new Set(targets.flatMap(listFiles))].filter((f) => SOURCE.test(f) && !TEST.test(f)).sort();
const moduleFiles = new Set(files.map((f) => f.replace(SOURCE, "")));

function largestLiteral(node) {
  let largest = 0;
  const visit = (n) => {
    if (ts.isObjectLiteralExpression(n)) largest = Math.max(largest, n.properties.length);
    if (ts.isFunctionLike(n)) return;
    ts.forEachChild(n, visit);
  };
  visit(node);
  return largest;
}

const result = { files: files.length, lines: 0, maxHookReturn: 0, maxHookReturnAt: "", crossFileProps: 0, maxElementProps: 0, maxElementAt: "", propInterfaceMax: 0, propInterfaceAt: "" };

for (const file of files) {
  const text = read(file);
  result.lines += text.split("\n").length;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKindFor(file));
  const localComponents = new Set();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !statement.importClause) continue;
    const spec = statement.moduleSpecifier.text;
    let resolved = null;
    if (spec.startsWith(".")) resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), spec));
    else if (spec.startsWith("@/")) resolved = "client/src/" + spec.slice(2);
    if (!resolved || !moduleFiles.has(resolved)) continue;
    const { name, namedBindings } = statement.importClause;
    if (name) localComponents.add(name.text);
    if (namedBindings && ts.isNamedImports(namedBindings)) {
      for (const element of namedBindings.elements) localComponents.add(element.name.text);
    }
  }
  const visit = (node) => {
    if (ts.isFunctionLike(node) && node.body) {
      const name = node.name && ts.isIdentifier(node.name) ? node.name.text : ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name) ? node.parent.name.text : "";
      if (/^use[A-Z0-9]/.test(name)) {
        const returns = [];
        if (!ts.isBlock(node.body)) returns.push(node.body);
        else {
          const walk = (n) => {
            if (ts.isFunctionLike(n)) return;
            if (ts.isReturnStatement(n) && n.expression) returns.push(n.expression);
            ts.forEachChild(n, walk);
          };
          ts.forEachChild(node.body, walk);
        }
        for (const expression of returns) {
          const size = largestLiteral(expression);
          if (size > result.maxHookReturn) {
            result.maxHookReturn = size;
            result.maxHookReturnAt = `${file} ${name}`;
          }
        }
      }
    }
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && localComponents.has(node.tagName.getText(source))) {
      const props = node.attributes.properties.length;
      result.crossFileProps += props;
      if (props > result.maxElementProps) {
        result.maxElementProps = props;
        result.maxElementAt = `${file} <${node.tagName.getText(source)}>`;
      }
    }
    if (ts.isInterfaceDeclaration(node) && /Props$/.test(node.name.text) && node.members.length > result.propInterfaceMax) {
      result.propInterfaceMax = node.members.length;
      result.propInterfaceAt = `${file} ${node.name.text}`;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}

console.log(JSON.stringify(result, null, 2));
