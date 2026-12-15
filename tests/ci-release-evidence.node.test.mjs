import assert from "node:assert/strict";
import { test } from "node:test";
import { assessRelease } from "../scripts/ci-release-evidence.mjs";

const sha = "a".repeat(40);
const head = "b".repeat(40);
const repo = "example/erp";
const serviceId = "srv-example";
const before = "2026-12-11T09:00:00Z";
const merged = "2026-12-11T10:00:00Z";
const certified = "2026-12-11T11:00:00Z";
const deployed = "2026-12-11T12:00:00Z";
const policy = {
  strictRequiredStatusChecks: true,
  requiredContexts: ["Check / Build / Lint / Test", "Security CI", "Business CI"],
  postMergeOnlyContexts: ["Main CI", "Main Certification"],
  retiredCompatibilityContexts: [],
};
const check = (name, head_sha, completed_at = before) => ({
  id: 1,
  name,
  head_sha,
  completed_at,
  status: "completed",
  conclusion: "success",
  app: { slug: "github-actions" },
});
function fixture() {
  return {
    sha,
    main: { protected: true, commit: { sha } },
    rules: [
      { type: "pull_request" },
      { type: "non_fast_forward" },
      { type: "deletion" },
      {
        type: "required_status_checks",
        parameters: {
          strict_required_status_checks_policy: true,
          required_status_checks: policy.requiredContexts.map((context) => ({ context })),
        },
      },
    ],
    pr: { number: 1, merged_at: merged, base: { ref: "main" }, merge_commit_sha: sha, head: { sha: head } },
    prChecks: policy.requiredContexts.map((name) => check(name, head)),
    mainChecks: [check("Main CI", sha, certified)],
    certificationRuns: [
      {
        id: 3,
        head_sha: sha,
        head_branch: "main",
        event: "workflow_dispatch",
        status: "completed",
        conclusion: "success",
        created_at: merged,
      },
    ],
    mainStatuses: [
      {
        id: 4,
        context: "Main Certification",
        state: "success",
        created_at: certified,
        target_url: "https://github.com/example/erp/actions/runs/3",
      },
    ],
    service: {
      id: serviceId,
      repo: "https://github.com/" + repo,
      branch: "main",
      autoDeployTrigger: "off",
      suspended: "not_suspended",
      serviceDetails: { healthCheckPath: "/api/health/ready" },
    },
    deploy: { id: "dep-example", status: "live", commit: { id: sha }, startedAt: deployed },
    readinessOk: true,
    dbStatus: "ok",
  };
}
const assess = (evidence, mode = "postdeploy") =>
  assessRelease(evidence, policy, { repository: repo, serviceId, mode });
test("exact PR, main and deployment evidence succeeds", () => {
  assert.equal(assess(fixture()).ok, true);
});
test("preflight does not require a deployed candidate", () => {
  const e = fixture();
  delete e.deploy;
  assert.equal(assess(e, "preflight").ok, true);
});
for (const [name, change] of [
  [
    "unprotected main",
    (e) => {
      e.main.protected = false;
    },
  ],
  [
    "main moved",
    (e) => {
      e.main.commit.sha = head;
    },
  ],
  [
    "missing force-push rule",
    (e) => {
      e.rules = e.rules.filter((r) => r.type !== "non_fast_forward");
    },
  ],
  [
    "wrong PR merge",
    (e) => {
      e.pr.merge_commit_sha = head;
    },
  ],
  [
    "missing PR gate",
    (e) => {
      e.prChecks.pop();
    },
  ],
  [
    "skipped gate",
    (e) => {
      e.prChecks[0].conclusion = "skipped";
    },
  ],
  [
    "stale PR gate",
    (e) => {
      e.prChecks[0].head_sha = sha;
    },
  ],
  [
    "late PR gate",
    (e) => {
      e.prChecks[0].completed_at = certified;
    },
  ],
  [
    "different check provider",
    (e) => {
      e.prChecks[0].app.slug = "other-app";
    },
  ],
  [
    "new failure overrides prior success",
    (e) => {
      e.prChecks.push({ ...e.prChecks[0], id: 2, conclusion: "failure" });
    },
  ],
  [
    "cancelled main smoke",
    (e) => {
      e.mainChecks[0].conclusion = "cancelled";
    },
  ],
  [
    "missing full certification",
    (e) => {
      e.certificationRuns = [];
    },
  ],
  [
    "wrong status run",
    (e) => {
      e.mainStatuses[0].target_url += "0";
    },
  ],
  [
    "unsafe auto deploy",
    (e) => {
      e.service.autoDeployTrigger = "commit";
    },
  ],
  [
    "checksPass cannot guarantee manual certification",
    (e) => {
      e.service.autoDeployTrigger = "checksPass";
    },
  ],
  [
    "wrong service",
    (e) => {
      e.service.id = "srv-other";
    },
  ],
  [
    "wrong deployed SHA",
    (e) => {
      e.deploy.commit.id = head;
    },
  ],
  [
    "deployment before certification",
    (e) => {
      e.deploy.startedAt = before;
    },
  ],
  [
    "unready deployment",
    (e) => {
      e.readinessOk = false;
    },
  ],
  [
    "database starting",
    (e) => {
      e.dbStatus = "starting";
    },
  ],
]) {
  test("rejects " + name, () => {
    const e = fixture();
    change(e);
    assert.equal(assess(e).ok, false);
  });
}
