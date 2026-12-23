// docs/MODULE-MAP.md must match the tree: every path in it exists, and every
// top-level page, route and service folder is on it.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const map = fs.readFileSync(path.join(root, "docs/MODULE-MAP.md"), "utf8");
const COLUMN_ROOTS = ["", "client/src/pages/", "server/routes/", "shared/schema/"];
const named = [...map.matchAll(/`([\w.-]+(?:\/[\w.-]+)*\/?)`/g)]
  .map((match) => match[1])
  .filter((name) => name.includes("/") || name.includes("."));

test("every path in the module map exists", () => {
  const missing = named.filter((name) => !COLUMN_ROOTS.some((base) => fs.existsSync(path.join(root, base, name))));
  assert.deepEqual(missing, [], "Fix these paths in docs/MODULE-MAP.md");
});

test("every page, route and service folder is on the module map", () => {
  const listed = new Set(named);
  // A named file or subfolder (`export/exportRoutes.ts`) covers its folder too.
  const covers = (base, folder) =>
    named.some((name) => name.startsWith(`${base}/${folder}/`) || name.startsWith(`${folder}/`)) ||
    listed.has(`${base}/${folder}`);
  const unlisted = ["client/src/pages", "server/routes", "server/services"].flatMap((base) =>
    fs
      .readdirSync(path.join(root, base), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("__") && !covers(base, entry.name))
      .map((entry) => `${base}/${entry.name}`)
  );
  assert.deepEqual(unlisted, [], "Add these folders to the right row of docs/MODULE-MAP.md");
});
