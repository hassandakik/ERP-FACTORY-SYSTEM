import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { classifyChanges } from "../scripts/ci-classify-changes.mjs";

const run = promisify(execFile);
const root = fileURLToPath(new URL("..", import.meta.url));
const ALL = ["backend", "build", "frontend", "i18n", "lint_format", "mobile", "repo_audits", "rtl", "typecheck"];
const CORE = ["backend", "build", "frontend", "lint_format", "repo_audits", "typecheck"];
const TEST_CORE = ["backend", "frontend", "lint_format", "repo_audits", "typecheck"];

function expectSelection(files, selected) {
  const flags = classifyChanges(files);
  assert.deepEqual(Object.keys(flags).sort(), ALL);
  assert.ok(Object.values(flags).every((value) => typeof value === "boolean"));
  assert.deepEqual(
    Object.keys(flags)
      .filter((key) => flags[key])
      .sort(),
    [...selected].sort()
  );
}

test("unknown, empty, or malformed changed-file input runs every lane", () => {
  for (const files of [null, undefined, [], "client/a.tsx", [""], [null], ["README.md", 42]]) {
    expectSelection(files, ALL);
  }
});

test("documentation-only changes retain repository audits without application work", () => {
  expectSelection(["README.md", "docs/engineering/testing.md"], ["repo_audits"]);
});

test("documentation within application directories preserves specialist selection", () => {
  expectSelection(["server/README.md"], ["repo_audits", "i18n"]);
  expectSelection(["client/README.md"], ["repo_audits", "mobile", "rtl", "i18n"]);
});

test("application paths select the original core and specialist lanes", () => {
  expectSelection(
    ["client/src/pages/Index.tsx"],
    ["repo_audits", "typecheck", "lint_format", "build", "frontend", "mobile", "rtl", "i18n"]
  );
  expectSelection(["public/favicon.svg"], ["repo_audits", "typecheck", "lint_format", "build", "frontend"]);
  expectSelection(["server/routes.ts"], ["repo_audits", "typecheck", "lint_format", "build", "backend", "i18n"]);
  expectSelection(["shared/schema.ts"], [...CORE, "i18n"]);
  expectSelection(["shared/applicationLanguageContract.ts"], [...CORE, "i18n", "rtl"]);
});

test("backend test edits retain independent startup builds without selecting the Build job", () => {
  expectSelection(["tests/orders.test.ts"], TEST_CORE);
  expectSelection(["tests/ui/widgets.test.tsx"], TEST_CORE);
});

test("migration edits keep database proof and also request type checking", () => {
  for (const file of [
    "migrations/0042_change.sql",
    "migration/schema.sql",
    "drizzle/002.sql",
    "db/schema.sql",
    "database/schema.sql",
  ]) {
    expectSelection([file], ["repo_audits", "typecheck", "build", "backend"]);
  }
});

test("ordinary scripts retain type and format gates", () => {
  expectSelection(["scripts/check-example.mjs"], ["repo_audits", "typecheck", "lint_format"]);
});

test("direct i18n gate inputs rerun the required audit", () => {
  for (const file of [
    "scripts/run-i18n-pr-ratchet.mjs",
    "scripts/verify-i18n-pr-ratchet.mjs",
    "scripts/audit-account-selector-new-code.mjs",
    "scripts/i18n-audit-lib.mjs",
  ]) {
    expectSelection([file], ["repo_audits", "typecheck", "lint_format", "i18n"]);
  }
  expectSelection(["tests/account-selector-audit.node.test.mjs"], [...TEST_CORE, "i18n"]);
});

test("similarly named unrelated helpers do not expand the i18n selector", () => {
  for (const file of ["scripts/run-i18n-pr-ratchet-notes.mjs", "scripts/audit-account-selector-preview.mjs"]) {
    expectSelection([file], ["repo_audits", "typecheck", "lint_format"]);
  }
  expectSelection(["tests/account-selector-preview.node.test.mjs"], TEST_CORE);
});

test("workflow, CI helper, and local action edits run every core and UI lane", () => {
  for (const file of [
    ".github/workflows/pr-checks.yml",
    ".github/workflows/security.yml",
    ".github/workflows/new.yaml",
    "scripts/ci-classify-changes.mjs",
    "scripts/ci-path-filter.mjs",
    ".github/actions/setup-node/action.yml",
    ".github/actions/setup-node/install.sh",
  ]) {
    expectSelection([file], ALL);
  }
});

test("package and toolchain edits retain their existing application selections", () => {
  for (const file of [
    "npm-shrinkwrap.json",
    ".node-version",
    ".nvmrc",
    "tsconfig.json",
    "vite.config.ts",
    "vitest.config.ts",
    "eslint.config.mjs",
    "drizzle.config.ts",
  ]) {
    expectSelection([file], CORE);
  }
  expectSelection(["package.json", "package-lock.json"], [...CORE, "mobile", "rtl"]);
});

test("unclassified paths run all application lanes", () => {
  expectSelection(["build/vitePlugin.ts"], CORE);
  expectSelection(["attached_assets/logo.svg"], CORE);
  expectSelection(["config/unknown-contract.json"], CORE);
});

test("a rename includes the old path so moved application code cannot escape checks", () => {
  expectSelection(
    ["docs/removed-route.md", "server/removed-route.ts"],
    ["repo_audits", "typecheck", "lint_format", "build", "backend", "i18n"]
  );
  expectSelection(
    ["docs/old-page.md", "client/src/pages/Old.tsx"],
    ["repo_audits", "typecheck", "lint_format", "build", "frontend", "mobile", "rtl", "i18n"]
  );
});

test("specialist documentation keeps its UI selection despite being a documentation path", () => {
  expectSelection(["docs/navigation/factory-navigation-registry.md"], ["repo_audits", "mobile"]);
  expectSelection(["docs/ui/mobile-tablet-web-regression.md"], ["repo_audits", "mobile"]);
  expectSelection(["docs/archive/mobile-responsive-phase-status.md"], ["repo_audits", "mobile"]);
  expectSelection(["docs/archive/translation/status.md"], ["repo_audits", "i18n"]);
});

test("specialist wildcard families retain every positive selection", () => {
  for (const file of [
    "scripts/verify-iphone-duo-layout.mjs",
    "scripts/lib/iphone-duo-viewports.mjs",
    "scripts/verify-mobile-responsive-dialogs.mjs",
    "scripts/verify-factory-mobile-sidebar.mjs",
    "scripts/verify-factory-blue-theme-layout.mjs",
    "scripts/lib/factory-mobile-fixture.mjs",
    "scripts/audit-ux-module-consistency.mjs",
    "scripts/prepare-phase9-browser-smoke-fixture.mjs",
    "scripts/run-phase9-language-browser-smoke.mjs",
    "scripts/lib/browser-smoke-fixture.mjs",
    "scripts/verify-bandwidth-summary.mjs",
    "scripts/verify-phase10-dialog-form-consistency.mjs",
  ]) {
    expectSelection([file], ["repo_audits", "typecheck", "lint_format", "mobile"]);
  }
  for (const file of [
    "tests/ui/factory-mobile-sidebar.test.tsx",
    "tests/ui/mobile-responsive-layout.test.ts",
    "tests/ui/nested/some-filter.test.tsx",
  ]) {
    expectSelection([file], [...TEST_CORE, "mobile"]);
  }
  for (const file of [
    "scripts/audit-i18n-labels.mjs",
    "scripts/verify-i18n-audit-classifier.mjs",
    "scripts/lib/ratchets.mjs",
  ]) {
    expectSelection([file], ["repo_audits", "typecheck", "lint_format", "rtl", "i18n"]);
  }
  expectSelection(
    ["scripts/verify-program7d-accessibility-responsive.mjs"],
    ["repo_audits", "typecheck", "lint_format", "rtl"]
  );
  expectSelection(["tests/phase14-i18n-release-gate.test.ts"], [...TEST_CORE, "rtl", "i18n"]);
  expectSelection(["tests/phase8-rtl-responsive-accessibility.test.ts"], [...TEST_CORE, "rtl"]);
  expectSelection(["config/ratchets.json"], [...CORE, "rtl", "i18n"]);
  expectSelection(["vitest.config.i18n-contracts.ts"], [...CORE, "rtl"]);
  expectSelection(["tsconfig.mobile.json"], [...CORE, "mobile"]);
});

async function runClassifier(env = {}, respond) {
  const directory = await mkdtemp(join(tmpdir(), "ci-classification-"));
  const output = join(directory, "outputs");
  const server = respond ? createServer(respond) : null;
  try {
    if (server) await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { stdout } = await run(process.execPath, ["scripts/ci-classify-changes.mjs"], {
      cwd: root,
      env: {
        GH_TOKEN: "fixture-token",
        GITHUB_REPOSITORY: "fixture/repository",
        GITHUB_EVENT_NAME: "pull_request",
        PR_NUMBER: "42",
        PUSH_BEFORE: "",
        PUSH_AFTER: "",
        GITHUB_API_URL: server ? `http://127.0.0.1:${server.address().port}` : "http://127.0.0.1:1",
        GITHUB_OUTPUT: output,
        ...env,
      },
    });
    const flags = Object.fromEntries(
      (await readFile(output, "utf8"))
        .trim()
        .split("\n")
        .map((line) => line.split("="))
    );
    return { flags, stdout };
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
}

function json(response, value, status = 200) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(value));
}

function expectAllOutputs(flags) {
  assert.deepEqual(Object.keys(flags).sort(), ALL);
  assert.ok(Object.values(flags).every((value) => value === "true"));
}

test("the CLI writes boolean outputs for a docs-only API response", async () => {
  const { flags } = await runClassifier({}, (_request, response) =>
    json(response, [{ filename: "README.md", status: "modified" }])
  );
  assert.deepEqual(flags, {
    repo_audits: "true",
    typecheck: "false",
    lint_format: "false",
    build: "false",
    backend: "false",
    frontend: "false",
    i18n: "false",
    rtl: "false",
    mobile: "false",
  });
});

test("the mock PR uses changed-file metadata only when the fixture supplies it", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "ci-host-event-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const eventPath = join(directory, "event.json");
  await writeFile(eventPath, JSON.stringify({ pull_request: { changed_files: 45 } }));
  t.mock.property(process, "env", { ...process.env, GITHUB_EVENT_PATH: eventPath, PR_CHANGED_FILES: "46" });

  const docsResponse = (_request, response) => json(response, [{ filename: "README.md", status: "modified" }]);
  const docs = await runClassifier({}, docsResponse);
  assert.equal(docs.flags.backend, "false");

  for (const [env, expected] of [
    [{ GITHUB_EVENT_PATH: eventPath }, 45],
    [{ PR_CHANGED_FILES: "46" }, 46],
  ]) {
    const { flags, stdout } = await runClassifier(env, docsResponse);
    expectAllOutputs(flags);
    assert.ok(stdout.includes(`file-count mismatch: expected ${expected}, received 1`), stdout);
  }
});

test("the CLI retains renamed paths returned by the existing API helper", async () => {
  const { flags } = await runClassifier({}, (_request, response) =>
    json(response, [{ filename: "docs/old-route.md", previous_filename: "server/old-route.ts", status: "renamed" }])
  );
  assert.equal(flags.backend, "true");
  assert.equal(flags.build, "true");
  assert.equal(flags.i18n, "true");
});

test("empty PR file responses run every lane", async () => {
  const { flags } = await runClassifier({}, (_request, response) => json(response, []));
  expectAllOutputs(flags);
});

test("a later API page failure cannot turn a partial documentation list into skipped gates", async () => {
  const { flags } = await runClassifier({}, (request, response) => {
    const page = new URL(request.url, "http://fixture").searchParams.get("page");
    json(
      response,
      page === "1"
        ? Array.from({ length: 100 }, (_, index) => ({ filename: `docs/${index}.md` }))
        : { message: "fixture API failure" },
      page === "1" ? 200 : 503
    );
  });
  expectAllOutputs(flags);
});

test("a PR at the API cap runs every lane", async () => {
  const { flags } = await runClassifier({}, (_request, response) =>
    json(
      response,
      Array.from({ length: 100 }, (_, index) => ({ filename: `docs/${index}.md` }))
    )
  );
  expectAllOutputs(flags);
});

test("a push comparison at the API cap runs every lane", async () => {
  const { flags } = await runClassifier(
    { GITHUB_EVENT_NAME: "push", PUSH_BEFORE: "a".repeat(40), PUSH_AFTER: "b".repeat(40) },
    (_request, response) =>
      json(response, { files: Array.from({ length: 300 }, (_, index) => ({ filename: `docs/${index}.md` })) })
  );
  expectAllOutputs(flags);
});

test("manual events and missing credentials run every lane without a diff", async () => {
  expectAllOutputs((await runClassifier({ GITHUB_EVENT_NAME: "workflow_dispatch" })).flags);
  expectAllOutputs((await runClassifier({ GH_TOKEN: "" })).flags);
});
