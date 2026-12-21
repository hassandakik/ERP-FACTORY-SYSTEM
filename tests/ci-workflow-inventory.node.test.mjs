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
  "main-ci.yml",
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
  const domain = loadWorkflow("domain-contracts.yml");
  const browser = loadWorkflow("e2e.yml");
  assert.deepEqual(domain.on.pull_request.branches, ["main"]);
  assert.ok(Object.hasOwn(domain.on, "workflow_dispatch"));
  assert.ok(!Object.hasOwn(browser.on, "pull_request"));
  assert.ok(Object.hasOwn(browser.on, "workflow_call"));
  assert.ok(Object.hasOwn(browser.on, "workflow_dispatch"));
  assert.equal(domain.jobs.browser.uses, "./.github/workflows/e2e.yml");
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

test("E2E does not duplicate the canonical source-line and migration jobs", () => {
  const e2e = loadWorkflow("e2e.yml");
  const core = loadWorkflow("pr-checks.yml");
  for (const [job, manualCondition] of [
    ["source-size", "inputs.only == 'code-file-line-policy'"],
    ["migrations", "inputs.only == 'database-migrations'"],
  ]) {
    assert.ok(!Object.hasOwn(e2e.jobs, job), job);
    assert.ok(core.jobs[job].if.includes("github.event_name == 'pull_request'"));
    assert.ok(core.jobs[job].if.includes("inputs.only == 'all'"));
    assert.ok(core.jobs[job].if.includes(manualCondition));
  }
  assert.ok(core.jobs.migrations.steps.some((step) => step.run === "npm run test:db:migrations"));
  assert.ok(core.jobs.migrations.steps.some((step) => step.run === "npm run verify:boot-no-ddl"));
});

test("weekly dependency scans have one owner while manual toolchain audits retain both scopes", () => {
  const security = loadWorkflow("security.yml").jobs["dependency-audit"];
  const maintenance = loadWorkflow("repo-maintenance.yml");
  assert.ok(!Object.hasOwn(maintenance.jobs, "full-tooling-audit"));
  assert.ok(!Object.hasOwn(maintenance.jobs, "paths"));
  assert.ok(security.if.includes("17 4 * * 1"));
  const commands = security.steps.map((step) => step.run).filter(Boolean);
  assert.equal(commands.filter((command) => command.includes("verify:dependency-audit")).length, 2);
  assert.ok(commands.includes("npm run verify:dependency-audit -- --report=production-audit.json"));
  assert.ok(commands.includes("npm run verify:dependency-audit -- --include-dev --report=full-dependency-audit.json"));
  assert.ok(!commands.some((command) => command.includes("npm audit ")));
  const manual = maintenance.jobs["production-health"].steps.filter((step) =>
    step.run?.includes("verify:dependency-audit")
  );
  assert.equal(manual.length, 2);
  assert.ok(manual.every((step) => step.if.includes("github.event_name == 'workflow_dispatch'")));
});

test("the automatic main smoke cannot masquerade as full certification", () => {
  const main = loadWorkflow("main-ci.yml");
  const certification = loadWorkflow("main-certification.yml");
  assert.deepEqual(main.on.push.branches, ["main"]);
  assert.ok(!Object.hasOwn(main.on, "pull_request"));
  assert.ok(Object.hasOwn(main.on, "workflow_dispatch"));
  assert.deepEqual(Object.keys(certification.on), ["workflow_dispatch"]);
  const job = main.jobs.smoke;
  assert.equal(job.name, "Main CI");
  assert.deepEqual(job.permissions, { contents: "read" });
  assert.equal(job.env.DATABASE_URL, "postgresql://postgres:postgres@127.0.0.1:5432/main_ci");
  const commands = job.steps.map((step) => step.run ?? "").join("\n");
  for (const command of [
    "npm run check",
    "npm run build",
    "npm run db:migrate",
    "npm run db:verify",
    "npm run verify:boot-no-ddl",
  ]) {
    assert.ok(commands.includes(command), command);
  }
  assert.doesNotMatch(commands, /gh api --method POST|statuses\//);
});

test("migration test files serialize cluster-wide role creation without removing proofs", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.match(pkg.scripts["test:db:migrations"], /^node --test --test-concurrency=1 /);
  assert.ok(pkg.scripts["test:db:migrations"].includes("tests/db/factory-master-bale-ref-sac.node.test.mjs"));
  assert.ok(pkg.scripts["test:db:migrations"].includes("tests/db/migration-runner.node.test.mjs"));
});

test("scheduled work is staggered, native smoke is weekly, and obsolete path jobs are absent", () => {
  const nightly = loadWorkflow("nightly-training-audit.yml");
  const native = loadWorkflow("native-builds.yml");
  assert.deepEqual(
    nightly.on.schedule.map(({ cron }) => cron),
    ["15 2 * * *", "17 0 * * *", "17 1 * * 0"]
  );
  assert.deepEqual(Object.keys(nightly.on).sort(), ["schedule", "workflow_dispatch"]);
  assert.ok(!Object.hasOwn(nightly.jobs, "paths"));
  assert.equal(nightly.jobs["record-training"].strategy["max-parallel"], 4);
  assert.ok(nightly.jobs["notify-transaction-failure"].if.includes("inputs.only == 'system-regression'"));
  assert.ok(!Object.hasOwn(native.jobs, "paths"));
  for (const job of ["desktop-shell", "mobile-shell", "verify-wrapper"]) {
    assert.ok(native.jobs[job].if.includes("43 6 * * 2"), job);
    assert.ok(native.jobs[job].if.includes("workflow_dispatch"), job);
  }
  assert.ok(native.jobs["build-msix"].if.includes("refs/tags/desktop-v"));
});

test("repair intake covers main smoke and certification without admitting PR runs", () => {
  const repair = loadWorkflow("repair-intake.yml");
  assert.deepEqual(repair.on.workflow_run.workflows, ["Security", "Main CI", "Main Certification"]);
  const job = repair.jobs["reconcile-main-workflow"];
  assert.ok(job.if.includes("github.event.workflow_run.head_repository.full_name == github.repository"));
  assert.ok(!job.if.includes("pull_request"));
  assert.ok(job.steps.every((step) => !step.uses));
  const shell = job.steps.map((step) => step.run ?? "").join("\n");
  assert.ok(shell.includes("Ignoring stale success on a previous main commit."));
  assert.ok(shell.includes("Scheduled security successes require lane-specific review"));
});

test("release recovery runs only from its own maintenance schedule or dispatch", () => {
  const maintenance = loadWorkflow("repo-maintenance.yml");
  assert.deepEqual(maintenance.permissions, {});
  // No push trigger: the workflow's other jobs would then run on every main push,
  // including the recovery job's own commit.
  assert.ok(!Object.hasOwn(maintenance.on, "push"));
  assert.ok(!Object.hasOwn(maintenance.on, "pull_request"));
  assert.ok(maintenance.on.schedule.some(({ cron }) => cron === "*/10 * * * *"));
  const selector = maintenance.on.workflow_dispatch.inputs.only;
  assert.ok(selector.options.includes("release-recovery"));
  assert.notEqual(selector.default, "release-recovery");
  const job = maintenance.jobs.recover;
  assert.ok(job.if.includes("github.event.schedule == '*/10 * * * *'"));
  assert.ok(job.if.includes("inputs.only == 'release-recovery'"));
  assert.deepEqual(job.permissions, { contents: "write" });
  assert.deepEqual(job.concurrency, { group: "automatic-release-main", "cancel-in-progress": false });
  assert.equal(job.steps.find(({ uses }) => uses?.startsWith("actions/checkout@"))?.with?.ref, "main");
});
