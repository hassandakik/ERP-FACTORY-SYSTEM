import { readFileSync, writeFileSync } from "node:fs";

const files = [
  "client/src/routes/ErpRoutes.tsx",
  "client/src/routes/AppRoutes.tsx",
  "client/src/routes/PosRoutes.tsx",
  "client/src/routes/erpStockReportAndAdminRoutes.tsx",
  "client/src/components/FactoryRoutes.tsx",
  "client/src/app/PropertiesRoutes.tsx",
];
const catalog = JSON.parse(readFileSync("shared/permissions-v2-page-catalog.json", "utf8"));
const covered = new Set(catalog.pages.flatMap((page) => page.paths));
const declared = new Set();
for (const file of files) {
  const source = readFileSync(file, "utf8");
  for (const match of source.matchAll(/(?:path\s*=\s*|\b[GR]\(\s*|location\s*===\s*)["'](\/[^"']*)["']/g)) {
    declared.add(match[1]);
  }
}
// This dispatcher uses startsWith rather than a literal Route registration.
declared.add("/retail/products/:id");
const supplemental = [...declared].filter((path) => !covered.has(path)).sort();
const filename = "shared/custom-route-supplement.json";
const expected = JSON.stringify(supplemental, null, 2) + "\n";
if (process.argv.includes("--write")) writeFileSync(filename, expected);
else if (readFileSync(filename, "utf8") !== expected) throw new Error("Custom page catalog drift: review route changes.");
console.log(JSON.stringify({ catalog: covered.size, supplemental: supplemental.length, total: covered.size + supplemental.length }));
