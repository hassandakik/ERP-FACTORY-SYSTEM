import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, chmod, writeFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadAutomationPolicyFile } from "../server/services/reportBuilder/automation-grant/automationPolicyFile.ts";

async function world(run) {
  const root = await mkdtemp(join(tmpdir(), "report-policy-"));
  await chmod(root, 0o700);
  await writeFile(join(root, ".report-builder-volume"), "report-builder-private-v1\n", { mode: 0o600 });
  try {
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test("missing approval file denies all automation", async () => {
  await world(async (root) => assert.deepEqual(await loadAutomationPolicyFile(root), { version: 1, owners: [] }));
});
test("only reads a bounded private regular approval file", async () => {
  await world(async (root) => {
    const file = join(root, ".report-builder-automation.json");
    await writeFile(file, '{"version":1,"owners":[]}', { mode: 0o600 });
    assert.deepEqual(await loadAutomationPolicyFile(root), { version: 1, owners: [] });
    await chmod(file, 0o644);
    await assert.rejects(loadAutomationPolicyFile(root));
  });
});
test("rejects symlink policy substitution and unsafe root permissions", async () => {
  await world(async (root) => {
    await symlink(join(root, ".report-builder-volume"), join(root, ".report-builder-automation.json"));
    await assert.rejects(loadAutomationPolicyFile(root));
    await rm(join(root, ".report-builder-automation.json"));
    await chmod(root, 0o755);
    await assert.rejects(loadAutomationPolicyFile(root));
  });
});
test("rejects missing provisioning marker and corrupt or oversized policy", async () => {
  await world(async (root) => {
    const file = join(root, ".report-builder-automation.json");
    await writeFile(file, "{", { mode: 0o600 });
    await assert.rejects(loadAutomationPolicyFile(root));
    await writeFile(file, " ".repeat(65537));
    await assert.rejects(loadAutomationPolicyFile(root));
    await writeFile(file, '{"version":1,"owners":[]}');
    await rm(join(root, ".report-builder-volume"));
    await assert.rejects(loadAutomationPolicyFile(root));
  });
});
