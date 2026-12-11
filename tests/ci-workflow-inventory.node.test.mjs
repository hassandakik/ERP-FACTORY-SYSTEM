import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import YAML from "yaml";

// The approved GitHub Actions workflow set. New checks belong in a job of the
// owning workflow (with a path filter and an `only` dispatch option), never in a
// per-phase, per-wave or one-time workflow file. See
// docs/operations/ci-workflow-guide.md ("Per-phase workflows are not allowed").
const APPROVED = [
  // Pull request, post-merge and release validation.
  "pr-checks.yml",
  "security.yml",
  "domain-contracts.yml",
  "e2e.yml",
  "native-builds.yml",
  "main-certification.yml",
  "release.yml",
  "bots.yml",
  // Maintenance with its own security boundary.
  "repo-maintenance.yml",
  "security-maintenance.yml",
  "repair-intake.yml",
  // Pinned by the training upload gateway's OIDC workflow_ref. Holds every
  // nightly and weekly job: training audit, recorder, publisher, whole-system
  // regression, mutation testing and the backup/restore rehearsal.
  "nightly-training-audit.yml",
].sort();

const workflowDir = new URL("../.github/workflows/", import.meta.url);

test("only approved workflow files exist", () => {
  const actual = readdirSync(workflowDir)
    .filter((name) => /\.ya?ml$/.test(name))
    .sort();
  const unexpected = actual.filter((name) => !APPROVED.includes(name));
  const missing = APPROVED.filter((name) => !actual.includes(name));
  assert.deepEqual(
    unexpected,
    [],
    `Unapproved workflow files: ${unexpected.join(", ")}. Add a job to the owning workflow instead.`
  );
  assert.deepEqual(
    missing,
    [],
    `Approved workflows missing: ${missing.join(", ")}. Update this list and the CI guide.`
  );
});

test("no per-phase or one-time workflow names", () => {
  const phased = readdirSync(workflowDir).filter((name) => /(phase|wave|once|temp|program)[-_.]?\d*/i.test(name));
  assert.deepEqual(phased, []);
});

function loadWorkflow(name) {
  return YAML.parse(readFileSync(new URL(name, workflowDir), "utf8"));
}

test("optional contract workflows run only for PRs targeting main", () => {
  for (const name of ["domain-contracts.yml", "e2e.yml"]) {
    const workflow = loadWorkflow(name);
    assert.deepEqual(workflow.on.pull_request.branches, ["main"]);
    assert.ok(Object.hasOwn(workflow.on, "workflow_dispatch"));
  }
  assert.equal(loadWorkflow("domain-contracts.yml").jobs.paths.if, "github.event_name == 'pull_request'");
});

test("manual selectors and scheduled lanes cannot displace unrelated pending runs", () => {
  for (const name of ["pr-checks.yml", "domain-contracts.yml", "e2e.yml", "security.yml", "security-maintenance.yml"]) {
    const group = loadWorkflow(name).concurrency.group;
    assert.ok(group.includes("github.event_name"), name);
    assert.ok(group.includes("github.event.schedule"), name);
    assert.ok(group.includes("inputs.only"), name);
  }
});

test("runner diagnostic is isolated from normal PR and full manual checks", () => {
  const workflow = loadWorkflow("pr-checks.yml");
  const job = workflow.jobs["runner-smoke"];
  assert.ok(workflow.on.workflow_dispatch.inputs.only.options.includes("runner-smoke"));
  assert.equal(job.if, "github.event_name == 'workflow_dispatch' && inputs.only == 'runner-smoke'");
  assert.deepEqual(job.strategy.matrix.runner, ["ubuntu-26.04", "ubuntu-latest", "ubuntu-24.04"]);
  assert.equal(job.strategy["fail-fast"], false);
  assert.equal(job["timeout-minutes"], 8);
  assert.deepEqual(job.permissions, {});
  assert.ok(!workflow.jobs["ci-gate"].needs.includes("runner-smoke"));
});
