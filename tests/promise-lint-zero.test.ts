import { loadESLint, type Linter } from "eslint";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { countFindings, promiseLintConfig } from "../scripts/verify-promise-lint.mjs";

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

describe("promise lint (zero findings)", () => {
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
    const eslint = new ESLint({
      cwd: root,
      overrideConfigFile: true,
      overrideConfig: promiseLintConfig(root) as Linter.Config[],
    });
    const results = await eslint.lintFiles(["server/**/*.ts"]);
    expect(countFindings(results, root)).toEqual({
      "@typescript-eslint/no-floating-promises": { "server/jobs.ts": 1 },
      "@typescript-eslint/no-misused-promises": { "server/jobs.ts": 1 },
    });
  }, 60_000);

  it("is a zero rule: no promise-lint baseline remains in config/ratchets.json", () => {
    const document = JSON.parse(fs.readFileSync(path.join(process.cwd(), "config/ratchets.json"), "utf8"));
    expect(Object.keys(document.ratchets)).not.toContain("promise-lint-ratchet");
  });
});
