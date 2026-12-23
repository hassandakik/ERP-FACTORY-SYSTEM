import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import YAML from "yaml";

import { validateGate, validateSelectedJobs } from "../scripts/ci-check-gate.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const lanes = [
  "repo_audits",
  "typecheck",
  "lint_format",
  "build",
  "backend",
  "frontend",
  "architecture",
  "architecture_regression",
];
const selected = {
  repo_audits: true,
  typecheck: true,
  lint_format: true,
  build: true,
  backend: true,
  frontend: true,
  architecture: true,
  architecture_regression: true,
};
const successful = {
  changes: "success",
  repo_audits: "success",
  typecheck: "success",
  lint_format: "success",
  build: "success",
  backend: "success",
  backend_coverage: "success",
  frontend: "success",
  architecture: "success",
  architecture_regression: "success",
};

test("the required aggregate waits for and validates both architecture jobs", () => {
  const workflow = YAML.parse(readFileSync(new URL("../.github/workflows/pr-checks.yml", import.meta.url), "utf8"));
  const gate = workflow.jobs["ci-gate"];
  const evaluate = gate.steps.find((step) => step.run === "node scripts/ci-check-gate.mjs");
  for (const [job, prefix] of [
    ["architecture-census", "ARCHITECTURE"],
    ["architecture-regression", "ARCHITECTURE_REGRESSION"],
  ]) {
    assert.ok(gate.needs.includes(job), `${job} must finish before the required gate`);
    assert.equal(evaluate.env[`${prefix}_RESULT`], `\u0024{{ needs.${job}.result }}`);
    assert.ok(evaluate.env[`${prefix}_SELECTED`]);
    assert.notEqual(workflow.jobs[job]["continue-on-error"], true);
    assert.ok(workflow.jobs[job].steps.every((step) => step["continue-on-error"] !== true));
  }
});

test("a selected core suite succeeds only when every component succeeds", () => {
  assert.deepEqual(validateGate(selected, successful), { ok: true, errors: [] });
});

test("explicitly unselected lanes may skip without weakening selected repository audits", () => {
  const flags = {
    repo_audits: true,
    typecheck: false,
    lint_format: false,
    build: false,
    backend: false,
    frontend: false,
    architecture: true,
    architecture_regression: true,
  };
  const results = {
    changes: "success",
    repo_audits: "success",
    typecheck: "skipped",
    lint_format: "skipped",
    build: "skipped",
    backend: "skipped",
    backend_coverage: "skipped",
    frontend: "skipped",
    architecture: "success",
    architecture_regression: "success",
  };
  assert.deepEqual(validateGate(flags, results), { ok: true, errors: [] });
});

test("workflow boolean strings obey the same contract as exported boolean flags", () => {
  const flags = {
    repo_audits: "true",
    typecheck: "true",
    lint_format: "false",
    build: "true",
    backend: "true",
    frontend: "false",
    architecture: "true",
    architecture_regression: "true",
  };
  const results = { ...successful, lint_format: "skipped", frontend: "skipped" };
  assert.deepEqual(validateGate(flags, results), { ok: true, errors: [] });
});

for (const lane of [...lanes, "backend_coverage"]) {
  for (const result of ["failure", "cancelled", "skipped", "neutral", "timed_out", "", undefined]) {
    test(`selected ${lane} rejects a ${String(result)} result`, () => {
      const verdict = validateGate(selected, { ...successful, [lane]: result });
      assert.equal(verdict.ok, false);
      assert.ok(verdict.errors.some((error) => error.includes(lane)));
    });
  }
}

for (const lane of lanes) {
  for (const flag of [undefined, null, "", "TRUE", "False", " true ", 0, 1, {}, []]) {
    test(`${lane} rejects missing or invalid selection ${JSON.stringify(flag)}`, () => {
      const results = { ...successful, [lane]: "skipped" };
      if (lane === "backend") results.backend_coverage = "skipped";
      const verdict = validateGate({ ...selected, [lane]: flag }, results);
      assert.equal(verdict.ok, false);
      assert.ok(verdict.errors.some((error) => error.includes(lane)));
    });
  }
  for (const result of ["success", "failure", "cancelled", "neutral", "", undefined]) {
    test(`unselected ${lane} requires skipped instead of ${String(result)}`, () => {
      const results = { ...successful, [lane]: result };
      if (lane === "backend") results.backend_coverage = "skipped";
      assert.equal(validateGate({ ...selected, [lane]: false }, results).ok, false);
    });
  }
}

test("backend coverage must skip when backend execution was not selected", () => {
  for (const result of ["success", "failure", "cancelled", "", undefined]) {
    const verdict = validateGate(
      { ...selected, backend: false },
      { ...successful, backend: "skipped", backend_coverage: result }
    );
    assert.equal(verdict.ok, false);
    assert.ok(verdict.errors.some((error) => error.includes("backend_coverage")));
  }
});

test("change detection must succeed even if application components are all green", () => {
  for (const result of ["failure", "cancelled", "skipped", "", undefined]) {
    const verdict = validateGate(selected, { ...successful, changes: result });
    assert.equal(verdict.ok, false);
    assert.ok(verdict.errors.some((error) => error.includes("changes")));
  }
});

test("missing selection and result objects fail closed without throwing", () => {
  assert.equal(validateGate(undefined, undefined).ok, false);
  assert.equal(validateGate(null, null).ok, false);
  assert.equal(validateGate({}, {}).ok, false);
});

test("gate diagnostics describe known outcomes without echoing unexpected values", () => {
  for (const outcome of ["success", "failure", "cancelled", "skipped"]) {
    const verdict = validateGate(selected, { ...successful, changes: outcome, build: outcome });
    if (outcome !== "success") assert.ok(verdict.errors.every((error) => error.includes(outcome)));
  }
  const unexpected = {
    toString() {
      throw new Error("Unexpected results must never be converted to log text");
    },
  };
  for (const component of ["changes", ...lanes, "backend_coverage"]) {
    const verdict = validateGate(selected, { ...successful, [component]: unexpected });
    assert.equal(verdict.ok, false);
    assert.ok(verdict.errors.some((error) => error.includes(component) && error.includes("invalid")));
  }
});

test("the CLI rejects arbitrary environment results without disclosing them in logs", () => {
  const unexpected = "fixture-sensitive-value\n::error::injected-annotation";
  const env = { CHANGES_RESULT: unexpected, BACKEND_COVERAGE_RESULT: unexpected };
  for (const lane of lanes) {
    env[`${lane.toUpperCase()}_SELECTED`] = "true";
    env[`${lane.toUpperCase()}_RESULT`] = unexpected;
  }
  const result = spawnSync(process.execPath, ["scripts/ci-check-gate.mjs"], {
    cwd: root,
    encoding: "utf8",
    env,
  });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.doesNotMatch(result.stderr, /fixture-sensitive-value|injected-annotation/);
  assert.equal(result.stderr.trimEnd().split("\n").length, lanes.length + 2);
  for (const component of ["changes", ...lanes, "backend_coverage"]) {
    assert.ok(result.stderr.includes(`${component}:`));
  }
});

test("the CLI accepts the existing workflow environment contract", () => {
  const result = spawnSync(process.execPath, ["scripts/ci-check-gate.mjs"], {
    cwd: root,
    encoding: "utf8",
    env: {
      ...process.env,
      CHANGES_RESULT: "success",
      REPO_AUDITS_SELECTED: "true",
      REPO_AUDITS_RESULT: "success",
      TYPECHECK_SELECTED: "false",
      TYPECHECK_RESULT: "skipped",
      LINT_FORMAT_SELECTED: "false",
      LINT_FORMAT_RESULT: "skipped",
      BUILD_SELECTED: "false",
      BUILD_RESULT: "skipped",
      BACKEND_SELECTED: "false",
      BACKEND_RESULT: "skipped",
      BACKEND_COVERAGE_RESULT: "skipped",
      FRONTEND_SELECTED: "false",
      FRONTEND_RESULT: "skipped",
      ARCHITECTURE_SELECTED: "false",
      ARCHITECTURE_RESULT: "skipped",
      ARCHITECTURE_REGRESSION_SELECTED: "false",
      ARCHITECTURE_REGRESSION_RESULT: "skipped",
    },
  });
  assert.equal(result.status, 0, result.stderr);
});

test("the CLI rejects a missing selection instead of interpreting it as false", () => {
  const result = spawnSync(process.execPath, ["scripts/ci-check-gate.mjs"], {
    cwd: root,
    encoding: "utf8",
    env: {
      ...process.env,
      CHANGES_RESULT: "success",
      REPO_AUDITS_SELECTED: "true",
      REPO_AUDITS_RESULT: "success",
      TYPECHECK_SELECTED: "",
      TYPECHECK_RESULT: "skipped",
      LINT_FORMAT_SELECTED: "false",
      LINT_FORMAT_RESULT: "skipped",
      BUILD_SELECTED: "false",
      BUILD_RESULT: "skipped",
      BACKEND_SELECTED: "false",
      BACKEND_RESULT: "skipped",
      BACKEND_COVERAGE_RESULT: "skipped",
      FRONTEND_SELECTED: "false",
      FRONTEND_RESULT: "skipped",
      ARCHITECTURE_SELECTED: "false",
      ARCHITECTURE_RESULT: "skipped",
      ARCHITECTURE_REGRESSION_SELECTED: "false",
      ARCHITECTURE_REGRESSION_RESULT: "skipped",
    },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /typecheck/);
});

test("specialist aggregate rejects failed, cancelled and unexpectedly skipped selected jobs", () => {
  for (const result of ["failure", "cancelled", "skipped", undefined]) {
    assert.equal(
      validateSelectedJobs(["contract"], { contract: "true" }, { changes: "success", contract: result }).ok,
      false
    );
  }
  assert.equal(
    validateSelectedJobs(["contract"], { contract: "false" }, { changes: "success", contract: "skipped" }).ok,
    true
  );
  assert.equal(validateSelectedJobs(["contract"], {}, { changes: "success", contract: "skipped" }).ok, false);
  assert.equal(
    validateSelectedJobs(["contract"], { contract: "false" }, { changes: "failure", contract: "skipped" }).ok,
    false
  );
});

test("all three PR gates await every named component and the browser workflow has one owner", () => {
  const load = (name) => YAML.parse(readFileSync(new URL(`../.github/workflows/${name}.yml`, import.meta.url), "utf8"));
  const cases = [
    [
      "pr-checks",
      "ci-gate",
      "core-specialists",
      [
        "i18n-audit",
        "rtl-accessibility",
        "mobile-responsive",
        "actionlint",
        "zizmor",
        "source-size",
        "shared-helpers",
        "migrations",
      ],
    ],
    [
      "security",
      "security-gate",
      "security",
      [
        "dependency-audit",
        "dependency-review",
        "secret-scan",
        "focused-security-readiness",
        "regression-scan",
        "fuzz",
        "analyze",
      ],
    ],
    [
      "domain-contracts",
      "business-gate",
      "business",
      ["offline", "stock-transfer", "intercompany", "engineering", "posting-postgres", "attendance", "browser"],
    ],
    [
      "e2e",
      "browser-gate",
      "browser",
      ["business-journeys", "realtime-browser-verification", "transactional-browser-e2e"],
    ],
  ];
  for (const [file, gate, group, components] of cases) {
    const workflow = load(file);
    const job = workflow.jobs[gate];
    const step = job.steps.find((s) => s.run === `node scripts/ci-check-gate.mjs --group=${group}`);
    assert.ok(step, group);
    for (const component of components) {
      assert.ok(job.needs.includes(component), `${group}: ${component}`);
      assert.ok(Object.values(step.env).includes(`\u0024{{ needs.${component}.result }}`), component);
      assert.notEqual(workflow.jobs[component]["continue-on-error"], true);
    }
  }
  assert.equal(load("domain-contracts").jobs.browser.uses, "./.github/workflows/e2e.yml");
  assert.ok(Object.hasOwn(load("e2e").on, "workflow_call"));
  assert.ok(!Object.hasOwn(load("e2e").on, "pull_request"));
});
