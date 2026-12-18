import { beforeAll, describe, expect, it } from "vitest";

import { TYPE_ESCAPE_SCAN, auditTypeEscapes, countFileEscapes } from "../scripts/audit-type-escapes.mjs";

describe("no type escapes", () => {
  // The audit parses every source file in the repository, so it is run once and
  // read by each assertion below; under coverage instrumentation running it per
  // test exceeds the default timeout.
  let report: ReturnType<typeof auditTypeEscapes>;

  beforeAll(() => {
    report = auditTypeEscapes();
  }, 180_000);

  it("scans the tests and scripts as well as the application", () => {
    // Tests are held to the same rule as the code they exercise: an `any` in a
    // mock hides exactly the type drift the test exists to catch.
    expect(TYPE_ESCAPE_SCAN.roots).toEqual(
      expect.arrayContaining(["server", "client/src", "shared", "tests", "scripts"])
    );
  });

  it("finds no type escape in server/, client/src, shared/, tests/ or scripts/", () => {
    // Forbidden outright: no baseline, no ceiling. ESLint enforces the same rule
    // (no-explicit-any, ban-ts-comment); this AST count also covers files ESLint
    // ignores and directives it would not see.
    expect(report.summary.scannedFiles).toBeGreaterThan(1000);
    expect(
      report.files.map((file) => `${file.path}: ${file.total}`),
      report.failures.join("\n")
    ).toEqual([]);
    expect(report.summary.typeEscapeTotal).toBe(0);
    expect(report.summary.suppressions).toBe(0);
    expect(report.summary.doubleCasts).toBe(0);
    expect(report.summary.asNever).toBe(0);
  });

  it("counts from the AST, not from source text", () => {
    // Guards the audit itself. A grep-based count reports all four of these as
    // escapes; only the last two are real, and miscounting either way makes the
    // baseline meaningless. This is the reason the audit parses.
    const source = [
      "// this helper accepts any of the three shapes",
      'const label = "as any";',
      "type Real = { value: any };",
      "const cast = input as any;",
      "",
    ].join("\n");

    const counts = countFileEscapes("sample.ts", source);
    expect(counts.explicitAny).toBe(1);
    expect(counts.asAny).toBe(1);
    expect(counts.suppressions).toBe(0);
  });

  it("counts type-position anys that a `: any` grep misses", () => {
    // The grep in the original audit matched `: any` only, so these four were
    // invisible — which is why the AST baseline came out ~2,300 higher than the
    // figure first reported.
    const source = [
      "const a: any[] = [];",
      "function b(): Promise<any> { return Promise.resolve(1); }",
      "type C = Record<string, any>;",
      "let d: Array<any>;",
      "",
    ].join("\n");

    expect(countFileEscapes("sample.ts", source).explicitAny).toBe(4);
  });

  it("identifies Drizzle result casts as the mechanical drawdown target", () => {
    const source = ["const rows = (result as any).rows;", "const other = (value as any).total;", ""].join("\n");

    const counts = countFileEscapes("sample.ts", source);
    expect(counts.asAny).toBe(2);
    // Only the `.rows` access is a discarded query result type.
    expect(counts.drizzleRowCasts).toBe(1);
  });

  it("counts double casts through unknown and casts to never", () => {
    const source = [
      "const a = input as unknown as Target;",
      "const b = (input as unknown) as Target;",
      "const c = <Target>(<unknown>input);",
      "handler(value as never);",
      "const fine = input as Target;",
      "const alsoFine = input as unknown;",
      'const text = "x as unknown as y";',
      "",
    ].join("\n");

    const counts = countFileEscapes("sample.ts", source);
    expect(counts.doubleCasts).toBe(3);
    expect(counts.asNever).toBe(1);
  });
});
