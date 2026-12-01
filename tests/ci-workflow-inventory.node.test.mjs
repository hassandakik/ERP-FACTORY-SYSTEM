import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import test from "node:test";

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
  "nightly.yml",
  "main-certification.yml",
  "release.yml",
  "bots.yml",
  // Maintenance with its own security boundary.
  "repo-maintenance.yml",
  "security-maintenance.yml",
  "repair-intake.yml",
  // Pinned by the training upload gateway's OIDC workflow_ref, or called by it.
  "nightly-training-audit.yml",
  "publish-training-video.yml",
  "training-videos.yml",
  "nightly-system-regression.yml",
  // Disabled in GitHub; merging them into an active workflow would re-enable them.
  "backup-restore-verification.yml",
  "ci-repair-bot.yml",
  "pullfrog.yml",
  "remote-support-rollout-e2e.yml",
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
