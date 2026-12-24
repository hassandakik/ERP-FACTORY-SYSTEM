import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { validateLiveProtection } from "../scripts/ci-live-protection.mjs";

const policy = JSON.parse(readFileSync(new URL("../config/pr-protection-policy.json", import.meta.url), "utf8"));

function statusRule(contexts = policy.requiredContexts) {
  return {
    type: "required_status_checks",
    parameters: {
      strict_required_status_checks_policy: true,
      required_status_checks: contexts.map((context) => ({ context, integration_id: null })),
    },
  };
}

function activeRules() {
  return [{ type: "pull_request" }, { type: "non_fast_forward" }, { type: "deletion" }, statusRule()];
}

test("the current repository policy is satisfied by strict active rules containing its contexts", () => {
  assert.deepEqual(validateLiveProtection(activeRules(), policy), []);
});

test("the main ruleset draft requires every policy context and keeps release recovery able to push", () => {
  const draft = JSON.parse(readFileSync(new URL("../docs/security/main-ruleset-draft.json", import.meta.url), "utf8"));
  assert.deepEqual(validateLiveProtection(draft.rules, policy), []);
  const types = draft.rules.map((rule) => rule.type);
  for (const type of ["pull_request", "required_status_checks", "non_fast_forward", "deletion"]) {
    assert.ok(types.includes(type), `draft is missing ${type}`);
  }
  assert.deepEqual(draft.conditions.ref_name.include, ["~DEFAULT_BRANCH"]);
  // GitHub Actions (app 15368) is the only bypass: the scheduled release recovery job pushes its bot commit.
  assert.deepEqual(draft.bypass_actors, [{ actor_id: 15368, actor_type: "Integration", bypass_mode: "always" }]);
});

test("required contexts may be distributed across strict active rules", () => {
  const rules = [statusRule(policy.requiredContexts.slice(0, 4)), statusRule(policy.requiredContexts.slice(4))];
  assert.deepEqual(validateLiveProtection(rules, policy), []);
});

test("additional active checks are allowed when they are not post-merge or retired contexts", () => {
  assert.deepEqual(
    validateLiveProtection([statusRule([...policy.requiredContexts, "Additional security review"])], policy),
    []
  );
});

for (const context of policy.requiredContexts) {
  test(`a missing live required context is rejected: ${context}`, () => {
    const rules = [statusRule(policy.requiredContexts.filter((value) => value !== context))];
    const errors = validateLiveProtection(rules, policy);
    assert.ok(
      errors.some((error) => error.includes(context) && /missing/i.test(error)),
      errors.join("\n")
    );
  });
}

for (const strict of [false, undefined, null, "true", 1]) {
  test(`a status-check rule must explicitly enable strict mode: ${String(strict)}`, () => {
    const rule = statusRule();
    rule.parameters.strict_required_status_checks_policy = strict;
    const errors = validateLiveProtection([rule], policy);
    assert.ok(
      errors.some((error) => /strict/i.test(error)),
      errors.join("\n")
    );
  });
}

test("a strict status-check rule does not hide another relaxed active rule", () => {
  const relaxed = statusRule(["Additional check"]);
  relaxed.parameters.strict_required_status_checks_policy = false;
  assert.ok(validateLiveProtection([statusRule(), relaxed], policy).some((error) => /strict/i.test(error)));
});

test("omitting the active required-status-check rule is rejected", () => {
  const errors = validateLiveProtection(
    activeRules().filter((rule) => rule.type !== "required_status_checks"),
    policy
  );
  assert.ok(
    errors.some((error) => /required_status_checks/.test(error)),
    errors.join("\n")
  );
});

for (const context of [...policy.postMergeOnlyContexts, ...policy.retiredCompatibilityContexts]) {
  test(`requiring a post-merge or retired context is rejected: ${context}`, () => {
    const errors = validateLiveProtection([statusRule([...policy.requiredContexts, context])], policy);
    assert.ok(
      errors.some((error) => error.includes(context) && /forbidden/i.test(error)),
      errors.join("\n")
    );
  });
}

test("malformed active-rule responses fail closed with useful errors", () => {
  for (const rules of [undefined, null, {}, { rules: activeRules() }, [], [null], [{}], [{ type: 5 }]]) {
    let errors;
    assert.doesNotThrow(() => {
      errors = validateLiveProtection(rules, policy);
    });
    assert.ok(errors.length > 0);
    assert.ok(errors.every((error) => typeof error === "string" && error.length > 0));
  }
});

test("malformed status-rule parameters cannot hide missing protection", () => {
  for (const parameters of [
    undefined,
    null,
    [],
    {},
    { strict_required_status_checks_policy: true },
    { strict_required_status_checks_policy: true, required_status_checks: "all" },
  ]) {
    let errors;
    assert.doesNotThrow(() => {
      errors = validateLiveProtection([{ type: "required_status_checks", parameters }], policy);
    });
    assert.ok(errors.length > 0);
    assert.ok(
      errors.some((error) => /parameters|required_status_checks/.test(error)),
      errors.join("\n")
    );
  }
});

test("malformed context entries are rejected even beside a complete valid rule", () => {
  for (const check of [null, {}, { context: "" }, { context: "  " }, { context: 3 }]) {
    const malformed = statusRule();
    malformed.parameters.required_status_checks = [check];
    const errors = validateLiveProtection([statusRule(), malformed], policy);
    assert.ok(
      errors.some((error) => /context/i.test(error)),
      errors.join("\n")
    );
  }
});

test("missing or malformed policy objects fail closed without throwing", () => {
  for (const input of [
    undefined,
    null,
    [],
    {},
    { ...policy, requiredContexts: [] },
    { ...policy, requiredContexts: "all" },
    { ...policy, requiredContexts: [null] },
  ]) {
    let errors;
    assert.doesNotThrow(() => {
      errors = validateLiveProtection(activeRules(), input);
    });
    assert.ok(
      errors.some((error) => /policy/i.test(error)),
      errors.join("\n")
    );
  }
});

test("the policy cannot disable strict protection or omit forbidden-context lists", () => {
  for (const input of [
    { ...policy, strictRequiredStatusChecks: false },
    { ...policy, strictRequiredStatusChecks: undefined },
    { ...policy, postMergeOnlyContexts: undefined },
    { ...policy, retiredCompatibilityContexts: null },
  ]) {
    assert.ok(validateLiveProtection(activeRules(), input).length > 0);
  }
});

test("duplicate or contradictory policy contexts are rejected", () => {
  assert.ok(
    validateLiveProtection(activeRules(), {
      ...policy,
      requiredContexts: [...policy.requiredContexts, policy.requiredContexts[0]],
    }).some((error) => /duplicate/i.test(error))
  );
  assert.ok(
    validateLiveProtection(activeRules(), { ...policy, postMergeOnlyContexts: [policy.requiredContexts[0]] }).some(
      (error) => /policy/i.test(error)
    )
  );
});

test("validation does not mutate live responses or repository policy", () => {
  const rules = activeRules();
  const before = JSON.stringify({ rules, policy });
  validateLiveProtection(rules, policy);
  assert.equal(JSON.stringify({ rules, policy }), before);
});

function runGovernance({ rules = activeRules(), mainProtected = true, event = {}, pulls } = {}) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const workflow = readFileSync(join(root, ".github/workflows/repo-maintenance.yml"), "utf8");
  const match = workflow.match(/ {10}node --input-type=module <<'NODE'\n([\s\S]*?)^ {10}NODE$/m);
  assert.ok(match, "The governance Node step must exist.");
  const source = match[1].replace(/^ {10}/gm, "");
  const sha = "a".repeat(40);
  const responses = {
    "/branches/main": { protected: mainProtected, commit: { sha } },
    "/rules/branches/main?per_page=100": rules,
    [`/commits/${sha}/pulls`]: pulls ?? [{ merged_at: "2026-11-24T00:00:00Z", base: { ref: "main" } }],
  };
  const fetchFixture = `
    const responses = ${JSON.stringify(responses)};
    globalThis.fetch = async (url, options) => {
      if ((options?.method ?? "GET") !== "GET") throw new Error("Governance attempted a write");
      const path = url.replace("https://api.github.com/repos/fixture/repo", "");
      if (!Object.hasOwn(responses, path)) throw new Error("Unexpected GitHub read: " + path);
      return new Response(JSON.stringify(responses[path]), { status: 200 });
    };
  `;
  const directory = mkdtempSync(join(tmpdir(), "ci-live-governance-"));
  try {
    const eventPath = join(directory, "event.json");
    writeFileSync(eventPath, JSON.stringify({ after: sha, forced: false, ...event }));
    return spawnSync(process.execPath, ["--input-type=module"], {
      cwd: root,
      input: fetchFixture + source,
      encoding: "utf8",
      timeout: 10000,
      env: {
        ...process.env,
        REPOSITORY: "fixture/repo",
        GH_TOKEN: "fixture-token",
        EVENT_NAME: "push",
        HEAD_SHA: sha,
        GITHUB_EVENT_PATH: eventPath,
      },
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test("the actual governance step accepts a governed merged-main push using GET requests only", () => {
  const result = runGovernance();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Release governance passed/);
});

test("the actual governance step enforces the imported live status validator", () => {
  const missingContext = runGovernance({ rules: [statusRule(policy.requiredContexts.slice(1))] });
  assert.notEqual(missingContext.status, 0);
  assert.match(missingContext.stderr, /Live main status-check policy drift/);
  assert.ok(missingContext.stderr.includes(policy.requiredContexts[0]));
  const weakRule = statusRule();
  weakRule.parameters.strict_required_status_checks_policy = false;
  assert.match(runGovernance({ rules: [weakRule] }).stderr, /strict_required_status_checks_policy/);
});

for (const [label, fixture, expected] of [
  ["unprotected main", { mainProtected: false }, /main is not protected/],
  [
    "missing non-fast-forward rule",
    { rules: activeRules().filter((rule) => rule.type !== "non_fast_forward") },
    /missing required rule.*non_fast_forward/,
  ],
  [
    "missing deletion rule",
    { rules: activeRules().filter((rule) => rule.type !== "deletion") },
    /missing required rule.*deletion/,
  ],
  ["forced push", { event: { forced: true } }, /Force pushes to main are forbidden/],
  ["deleted main ref", { event: { after: "0".repeat(40) } }, /main deletion/],
  ["direct push without a merged PR", { pulls: [] }, /Direct pushes are forbidden/],
]) {
  test(`the actual governance step still rejects ${label}`, () => {
    const result = runGovernance(fixture);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, expected);
  });
}
