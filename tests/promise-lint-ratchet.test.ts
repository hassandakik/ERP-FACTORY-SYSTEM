import { loadESLint, type Linter } from "eslint";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { compare, countFindings, promiseLintConfig } from "../scripts/audit-promise-lint-ratchet.mjs";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function fixture(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "promise-lint-"));
  roots.push(root);
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  }
  return root;
}

const tsconfig = JSON.stringify({
  include: ["server/**/*"],
  compilerOptions: { strict: true, target: "ES2022", module: "ESNext", moduleResolution: "bundler", types: [] },
});

describe("promise lint ratchet", () => {
  it("reports floating and misused promises with type information, and ignores tests", async () => {
    const root = fixture({
      "tsconfig.json": tsconfig,
      "server/jobs.ts": [
        "async function save(): Promise<number> { return 1; }",
        "export function run(): void {",
        "  save();", // floating
        "  void save();", // deliberate fire-and-forget: allowed
        "  save().catch(() => undefined);", // handled: allowed
        "  if (save()) return;", // misused: a promise in a condition
        "}",
        "export async function ok(): Promise<number> { return await save(); }",
      ].join("\n"),
      "server/jobs.test.ts": "async function s() {}\ns();\n",
    });
    const ESLint = await loadESLint();
    const eslint = new ESLint({ cwd: root, overrideConfigFile: true, overrideConfig: promiseLintConfig(root) as Linter.Config[] });
    const results = await eslint.lintFiles(["server/**/*.ts"]);
    expect(countFindings(results, root)).toEqual({
      "@typescript-eslint/no-floating-promises": { "server/jobs.ts": 1 },
      "@typescript-eslint/no-misused-promises": { "server/jobs.ts": 1 },
    });
  }, 60_000);

  it("fails a rise or a new file and reports a fall as a drawdown", () => {
    const floating = "@typescript-eslint/no-floating-promises";
    const misused = "@typescript-eslint/no-misused-promises";
    const baseline = { [floating]: { "a.ts": 2, "b.ts": 1 }, [misused]: {} };
    const actual = { [floating]: { "a.ts": 3 }, [misused]: { "c.ts": 1 } };
    const { regressions, drawdowns } = compare(baseline, actual);
    expect(regressions).toEqual([
      { rule: floating, file: "a.ts", baseline: 2, actual: 3 },
      { rule: misused, file: "c.ts", baseline: 0, actual: 1 },
    ]);
    expect(drawdowns).toEqual([{ rule: floating, file: "b.ts", baseline: 1, actual: 0 }]);
  });
});
