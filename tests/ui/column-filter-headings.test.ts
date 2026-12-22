import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

// Inspect JSX siblings, including fragments returned by dynamic header helpers.
// Fallback expressions and separate mobile/desktop blocks are not adjacent labels.
function labelledMenu(child: ts.JsxChild): boolean {
  if (ts.isJsxSelfClosingElement(child) || ts.isJsxElement(child)) {
    const tag = ts.isJsxElement(child) ? child.openingElement : child;
    if (!/(ColumnFilter(Menu)?|HeaderFilter(Menu)?)$/.test(tag.tagName.getText())) return false;
    return !tag.attributes.properties.some(
      (prop) =>
        ts.isJsxAttribute(prop) &&
        prop.name.getText() === "iconOnly" &&
        (!prop.initializer || prop.initializer.getText() === "{true}")
    );
  }
  if (!ts.isJsxExpression(child) || !child.expression || !ts.isCallExpression(child.expression)) return false;
  const call = child.expression;
  const surface = call.arguments[1];
  return (
    /(?:\.render|renderHeader|renderColumnHeader|renderFilter)$/.test(call.expression.getText()) &&
    !!surface &&
    ts.isStringLiteral(surface) &&
    surface.text === "desktop" &&
    call.arguments[2]?.kind !== ts.SyntaxKind.TrueKeyword
  );
}

function headingText(child: ts.JsxChild): boolean {
  if (ts.isJsxText(child)) return /[\p{L}\d]/u.test(child.text);
  if (ts.isJsxExpression(child))
    return /^(?:.*\.)?(?:label|title|headerText)$/i.test(child.expression?.getText() ?? "");
  if (!ts.isJsxElement(child) || child.openingElement.tagName.getText() !== "span") return false;
  return !/hidden|sr-only|print-only/.test(child.openingElement.getText()) && child.children.some(headingText);
}

function duplicates(source: string): number[] {
  const file = ts.createSourceFile("header.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lines: number[] = [];
  function visit(node: ts.Node) {
    if (
      (ts.isJsxElement(node) || ts.isJsxFragment(node)) &&
      node.children.some(labelledMenu) &&
      node.children.some(headingText)
    ) {
      lines.push(file.getLineAndCharacterOfPosition(node.getStart()).line + 1);
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return lines;
}

it("detects fixed and dynamic double labels while allowing icon-only and fallback headers", () => {
  expect(duplicates(`<TableHead>Qty {menus.render("qty", "desktop")}</TableHead>`)).toEqual([1]);
  expect(duplicates(`<>{label} {rules.render(field, "desktop")}</>`)).toEqual([1]);
  expect(duplicates(`<th><span>Date</span><ColumnFilterMenu label="Date" /></th>`)).toEqual([1]);
  expect(duplicates(`<th>Date <ColumnFilterMenu iconOnly label="Date" /></th>`)).toEqual([]);
  expect(duplicates(`<th>{menus?.render("date", "desktop") ?? "Date"}</th>`)).toEqual([]);
  expect(duplicates(`<th><span className="sm:hidden">Date</span>{menus.render("date", "desktop")}</th>`)).toEqual([]);
});

it("keeps visible labels separate from already labelled column filters throughout the client", () => {
  const root = join(process.cwd(), "client/src");
  const findings: string[] = [];
  for (const path of readdirSync(root, { recursive: true, encoding: "utf8" })) {
    if (!/\.[jt]sx$/.test(path)) continue;
    const source = readFileSync(join(root, path), "utf8");
    if (!/desktop|ColumnFilter|HeaderFilter/.test(source)) continue;
    for (const line of duplicates(source)) findings.push(`${path}:${line}`);
  }
  expect(findings).toEqual([]);
}, 30000);
