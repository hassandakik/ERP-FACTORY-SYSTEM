import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { changedFilesForEvent, evaluate, compileGlob, parseFilters } from "../scripts/ci-path-filter.mjs";

afterEach(() => vi.unstubAllGlobals());

const pullEnv = {
  GITHUB_REPOSITORY: "o/r",
  GH_TOKEN: "fixture-token",
  GITHUB_EVENT_NAME: "pull_request",
  PR_NUMBER: "1",
};

function apiPages(...pages: unknown[]) {
  let index = 0;
  vi.stubGlobal("fetch", async () => Response.json(pages[index++]));
}

describe("consolidated-workflow path filter", () => {
  it("follows GitHub filter semantics for * and **", () => {
    expect(compileGlob("client/**").test("client/src/a/b.tsx")).toBe(true);
    expect(compileGlob("client/**").test("clientx/a.ts")).toBe(false);
    expect(compileGlob("server/edge/phase8*.mjs").test("server/edge/phase8Apply.mjs")).toBe(true);
    expect(compileGlob("server/edge/phase8*.mjs").test("server/edge/sub/phase8Apply.mjs")).toBe(false);
    expect(compileGlob("server/edge/phase9Stock*").test("server/edge/phase9StockApply.ts")).toBe(true);
    expect(compileGlob("package.json").test("package.json")).toBe(true);
    expect(compileGlob("package.json").test("client/package.json")).toBe(false);
    expect(compileGlob(".github/workflows/**").test(".github/workflows/e2e.yml")).toBe(true);
    expect(compileGlob("docs/archive/remote-support-phase-*.md").test("docs/archive/remote-support-phase-3.md")).toBe(
      true
    );
    expect(compileGlob("**/x.ts").test("x.ts")).toBe(true);
    expect(compileGlob("**/x.ts").test("a/b/x.ts")).toBe(true);
  });

  it("matches zero or more whole directories for **/", () => {
    expect(compileGlob("a/**/x.ts").test("a/x.ts")).toBe(true);
    expect(compileGlob("a/**/x.ts").test("a/b/c/x.ts")).toBe(true);
    expect(compileGlob("a/**/x.ts").test("a/bx.ts")).toBe(false);
  });

  it("stays linear on adversarial input (no regular-expression backtracking)", () => {
    const started = performance.now();
    expect(compileGlob("*/**/**/**/**/**/**/**/**/**z").test(`${"a/".repeat(500)}b`)).toBe(false);
    expect(compileGlob("**a**a**a**a**a**a**b").test("a".repeat(500))).toBe(false);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it("refuses unsupported syntax instead of silently narrowing a filter", () => {
    for (const pattern of ["a?.ts", "!client/**", "a+b", "[ab].ts", ""]) {
      expect(() => compileGlob(pattern)).toThrow();
    }
  });

  it("parses filter blocks and rejects malformed definitions", () => {
    const filters = parseFilters("[one]\nclient/**\n'server/**'\n\n[two]\n\"package.json\"\n");
    expect([...filters.keys()]).toEqual(["one", "two"]);
    expect(filters.get("one").map((p: { pattern: string }) => p.pattern)).toEqual(["client/**", "server/**"]);
    expect(() => parseFilters("client/**")).toThrow();
    expect(() => parseFilters("[a]\n[a]\nx")).toThrow();
    expect(() => parseFilters("[empty]\n")).toThrow();
    expect(() => parseFilters("")).toThrow();
  });

  it("matches only filters whose patterns cover a changed file", () => {
    const filters = parseFilters("[ui]\nclient/**\n[db]\nmigrations/**\n");
    expect(evaluate(filters, ["client/src/App.tsx", "README.md"])).toEqual({ ui: true, db: false });
    expect(evaluate(filters, ["README.md"])).toEqual({ ui: false, db: false });
  });

  it("fails open when an empty API result cannot establish a safe diff", () => {
    const filters = parseFilters("[ui]\nclient/**\n[db]\nmigrations/**\n");
    expect(evaluate(filters, [])).toEqual({ ui: true, db: true });
  });

  it("fails open when the changed files are unknown or the filter itself changed", () => {
    const filters = parseFilters("[ui]\nclient/**\n[db]\nmigrations/**\n");
    expect(evaluate(filters, null)).toEqual({ ui: true, db: true });
    expect(evaluate(filters, ["scripts/ci-path-filter.mjs"])).toEqual({ ui: true, db: true });
  });

  it("treats events without a reliable diff as unknown", async () => {
    const base = { GITHUB_REPOSITORY: "o/r", GH_TOKEN: "t" };
    expect((await changedFilesForEvent({ ...base, GITHUB_EVENT_NAME: "schedule" })).files).toBeNull();
    expect((await changedFilesForEvent({ ...base, GITHUB_EVENT_NAME: "workflow_dispatch" })).files).toBeNull();
    expect(
      (
        await changedFilesForEvent({
          ...base,
          GITHUB_EVENT_NAME: "push",
          PUSH_BEFORE: "0".repeat(40),
          PUSH_AFTER: "a".repeat(40),
        })
      ).files
    ).toBeNull();
    expect(
      (await changedFilesForEvent({ ...base, GITHUB_EVENT_NAME: "push", PUSH_BEFORE: "", PUSH_AFTER: "" })).files
    ).toBeNull();
    expect((await changedFilesForEvent({ GITHUB_EVENT_NAME: "pull_request", PR_NUMBER: "1" })).files).toBeNull();
  });

  it.each([
    ["missing filename", { status: "modified" }],
    ["empty filename", { filename: "", status: "modified" }],
    ["non-string filename", { filename: 42, status: "modified" }],
    ["missing previous rename path", { filename: "docs/new.md", status: "renamed" }],
    ["empty previous rename path", { filename: "docs/new.md", previous_filename: "", status: "renamed" }],
    ["non-string previous path", { filename: "docs/new.md", previous_filename: 42, status: "renamed" }],
    ["null file record", null],
  ])("invalidates the whole pull diff for %s", async (_label, malformed) => {
    apiPages([{ filename: "README.md", status: "modified" }, malformed]);
    expect((await changedFilesForEvent(pullEnv)).files).toBeNull();
  });

  it("invalidates malformed compare records rather than silently dropping them", async () => {
    apiPages({ files: [{ filename: "README.md", status: "modified" }, { status: "removed" }] });
    expect(
      (
        await changedFilesForEvent({
          ...pullEnv,
          GITHUB_EVENT_NAME: "push",
          PUSH_BEFORE: "a".repeat(40),
          PUSH_AFTER: "b".repeat(40),
        })
      ).files
    ).toBeNull();
  });

  it("rejects a short page that disagrees with the declared pull-request file count", async () => {
    apiPages([{ filename: "README.md", status: "modified" }]);
    expect((await changedFilesForEvent({ ...pullEnv, PR_CHANGED_FILES: "2" })).files).toBeNull();
  });

  it("rejects counts smaller than the returned file list", async () => {
    apiPages([{ filename: "README.md", status: "modified" }]);
    expect((await changedFilesForEvent({ ...pullEnv, PR_CHANGED_FILES: "0" })).files).toBeNull();
  });

  it("checks the event payload count when no explicit count is supplied", async () => {
    const directory = mkdtempSync(join(tmpdir(), "ci-event-"));
    const eventPath = join(directory, "event.json");
    writeFileSync(eventPath, JSON.stringify({ pull_request: { changed_files: 2 } }));
    try {
      apiPages([{ filename: "README.md", status: "modified" }]);
      expect((await changedFilesForEvent({ ...pullEnv, GITHUB_EVENT_PATH: eventPath })).files).toBeNull();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("counts raw rename entries instead of counting both resulting paths", async () => {
    apiPages([{ filename: "docs/new.md", previous_filename: "server/old.ts", status: "renamed" }]);
    expect((await changedFilesForEvent({ ...pullEnv, PR_CHANGED_FILES: "1" })).files).toEqual([
      "docs/new.md",
      "server/old.ts",
    ]);
  });

  it("accepts a complete multi-page response with the declared raw entry count", async () => {
    const firstPage = Array.from({ length: 100 }, (_, index) => ({ filename: `docs/${index}.md`, status: "modified" }));
    apiPages(firstPage, [{ filename: "server/last.ts", status: "modified" }]);
    const result = await changedFilesForEvent({ ...pullEnv, PR_CHANGED_FILES: "101" });
    expect(result.files).toEqual([...firstPage.map((entry) => entry.filename), "server/last.ts"]);
  });

  it("rejects an invalid declared count instead of treating it as unavailable", async () => {
    apiPages([{ filename: "README.md", status: "modified" }]);
    expect((await changedFilesForEvent({ ...pullEnv, PR_CHANGED_FILES: "unknown" })).files).toBeNull();
  });
});
