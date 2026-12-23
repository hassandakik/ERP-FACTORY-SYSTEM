/**
 * Unit tests of browser code that live outside tests/ui: they import from
 * client/src and nothing from the server. The backend suite runs them too, but
 * only the frontend suite counts coverage of client/src.
 */
import { globSync, readFileSync } from "node:fs";
import path from "node:path";

const IMPORT = /from\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']/g;
const CLIENT = /^@\/|(?:^|\/)client\/src\//;
const SERVER = /(?:^|\/)server\/|supertest|\/db$|(?:^|\/)helpers\//;

/** Repository-relative paths, sorted. */
export function clientLogicTests(root) {
  return globSync("tests/**/*.test.ts", { cwd: root })
    .map((file) => file.split(path.sep).join("/"))
    .filter((file) => {
      if (file.startsWith("tests/ui/")) return false;
      const imports = [...readFileSync(path.join(root, file), "utf8").matchAll(IMPORT)].map(([, from, lazy]) => from ?? lazy);
      return imports.some((name) => CLIENT.test(name)) && !imports.some((name) => SERVER.test(name));
    })
    .sort();
}
