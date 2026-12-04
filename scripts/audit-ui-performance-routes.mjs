// Run from the repository root: node scripts/audit-ui-performance-routes.mjs
// Add --check to compare against the committed Phase 1 inventory.
// Emits one TSV row per explicit pathname and route registry. Query-string tabs
// share their parent route. Permissions, company selection and catch-all
// redirects determine which registered paths a given user can actually open.
import { readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import ts from "typescript";
import { moduleFamilyFiles } from "./lib/readModuleFamily.mjs";

const routes = new Map();
const hotPaths = new Map([
  ["factory /factory/stock-entry", "Stock Entry History: backdate, pagination, scroll"],
  ["factory /factory/bales-hub", "Bale Explorer: history tab, search, export"],
  ["factory /factory/bales-history", "Bale Explorer: history, search, export"],
  ["factory /factory/net-position-details", "Factory Net Position: dated balance breakdown"],
  ["erp /net-position-details", "ERP Net Profit: date range and currency conversion"],
  ["erp /accounts", "ERP Accounts: balances and ledger drilldown"],
  ["factory /factory/accounts", "Factory Accounts: balances and ledger drilldown"],
  ["factory /factory/payroll-hub", "Payroll and Benefits: roster, payroll history, bulk payment"],
  ["factory /factory/daybook", "Factory Daybook: dated page, totals, export"],
  ["factory /factory/parties", "Suppliers and Customers: directories, balances, statements"],
  ["factory /factory/customers/:id", "Customer statement: transaction history"],
]);

function walk(node, visit) {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

function ancestor(node, predicate) {
  for (let current = node.parent; current; current = current.parent) {
    if (predicate(current)) return current;
  }
}

function scan(path, visit) {
  const source = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true);
  function add(workspace, pathname, declaration) {
    const key = workspace + " " + pathname;
    const line = source.getLineAndCharacterOfPosition(declaration.getStart()).line + 1;
    const row = routes.get(key) ?? { workspace, pathname, definitions: new Set() };
    row.definitions.add(path + ":" + line);
    routes.set(key, row);
  }
  walk(source, (node) => visit(node, add, path));
}

// Read extracted siblings using the same policy as the repository's device
// inventory. Parse JSX so multiline attributes, guarded JSX and R/G wrapper
// calls all carry their actual file and line.
for (const [group, root] of Object.entries({
  public: "client/src/App.tsx",
  erp: "client/src/routes/ErpRoutes.tsx",
  factory: "client/src/components/FactoryRoutes.tsx",
  properties: "client/src/app/PropertiesRoutes.tsx",
  pos: "client/src/routes/PosRoutes.tsx",
})) {
  for (const member of moduleFamilyFiles(resolve(root))) {
    scan(relative(process.cwd(), member), (node, add, path) => {
      let literal;
      if (ts.isCallExpression(node) && ["R", "G"].includes(node.expression.getText())) {
        literal = node.arguments[0];
      } else if (
        (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText() === "Route"
      ) {
        const attribute = node.attributes.properties.find((property) =>
          ts.isJsxAttribute(property) && property.name.getText() === "path"
        );
        if (!attribute) return; // catch-all
        literal = attribute.initializer;
        if (ts.isJsxExpression(literal)) {
          // The guarded wrapper receives its path at its R/G call sites. The
          // mapped Properties aliases are expanded from their registry below.
          const parameter = literal.expression?.getText();
          if (path.endsWith("/useErpRouteGuards.tsx") && parameter === "path") return;
          if (group === "properties" && parameter === "from" &&
            ancestor(node, (parent) => ts.isCallExpression(parent) &&
              parent.expression.getText() === "Object.entries(PROPERTIES_LEGACY_RENTAL_REDIRECTS).map")) return;
          literal = literal.expression;
        }
      } else return;
      if (!literal || !ts.isStringLiteralLike(literal)) throw Error("Unresolved route at " + path + " " + node.getText());
      let workspace = group;
      if (group === "erp" && /^\/sp(?:\/|$)/.test(literal.text)) workspace = "supplier-partner";
      if (group === "pos" && ancestor(node, (parent) =>
        ts.isIfStatement(parent) && parent.expression.getText().includes('companyType === "retail"')
      )) workspace = "retail-pos";
      add(workspace, literal.text, node);
    });
  }
}

// Retail and the shared report pilot also dispatch directly on location.
function locationPath(node, location) {
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken &&
    node.left.getText() === location && ts.isStringLiteralLike(node.right)) return node.right.text;
  if (ts.isCallExpression(node) && node.expression.getText() === location + ".startsWith" &&
    ts.isStringLiteralLike(node.arguments[0])) return node.arguments[0].text + "*";
}

for (const [workspace, path] of [
  ["retail-admin", "client/src/routes/AppRoutes.tsx"],
  ["shared", "client/src/app/ReportBuilderPilotRoute.tsx"],
]) {
  scan(path, (node, add) => {
    const pathname = locationPath(node, "location");
    if (pathname) add(workspace, pathname, node);
  });
}

scan("client/src/properties/config/propertiesNavigation.ts", (node, add) => {
  if (ts.isPropertyAssignment(node) && ts.isStringLiteral(node.name) &&
    ancestor(node, (parent) => ts.isVariableDeclaration(parent) &&
      parent.name.getText() === "PROPERTIES_LEGACY_RENTAL_REDIRECTS")) add("properties", node.name.text, node);
});

// Explicit bookmarks redirected by the company guard are identifiable route
// entries too. Its generic company-prefix and access fallback rules are not.
scan("client/src/app/authenticatedAppRouteGuard.ts", (node, add) => {
  if (ts.isStringLiteral(node) &&
    ancestor(node, (parent) => ts.isVariableDeclaration(parent) && parent.name.getText() === "RETAIL_INVENTORY_ALIASES")) {
    add("retail-admin", node.text, node);
    return;
  }
  const pathname = locationPath(node, "currentLocation");
  if (!pathname) return;
  const condition = ancestor(node, ts.isIfStatement)?.expression.getText() ?? "";
  if (condition.startsWith("isRetailCompany &&")) add("retail-admin", pathname, node);
  if (condition.startsWith("isPropertiesCompany &&")) add("properties", pathname, node);
  if (condition.startsWith("isSupplierPartnerCompany &&")) add("supplier-partner", pathname, node);
});

for (const key of hotPaths.keys()) {
  if (!routes.has(key)) throw Error("Priority route missing from registry: " + key);
}
const lines = ["registry\tpath\tpath_type\tpriority_workload\tdefinition"];
for (const key of [...routes.keys()].sort()) {
  const { workspace, pathname, definitions } = routes.get(key);
  const kind = pathname.includes("*") ? "prefix" : /:\w+/.test(pathname) ? "parameterized" : "static";
  lines.push([workspace, pathname, kind, hotPaths.get(key) ?? "", [...definitions].join(", ")].join("\t"));
}
const result = lines.join("\n") + "\n";
if (process.argv.includes("--check")) {
  const snapshot = "docs/archive/performance/system-performance-phase1/routes.tsv";
  if (readFileSync(snapshot, "utf8") !== result) throw Error("Route inventory differs from " + snapshot);
  console.log("Verified " + routes.size + " workspace/path registrations");
} else {
  process.stdout.write(result);
}
