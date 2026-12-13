import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("production code-agent policy cannot be enabled by a feature flag", async () => {
  const { isCodeAgentEnabled, requireCodeAgentEnabled } = await import("../server/security/codeAgentPolicy.ts");
  assert.equal(isCodeAgentEnabled({ NODE_ENV: "production" }), false);
  assert.equal(isCodeAgentEnabled({ NODE_ENV: "production", CODE_AGENT_ENABLED: "1" }), false);
  // Opt-in outside production: off without the flag, on only when turned on.
  assert.equal(isCodeAgentEnabled({ NODE_ENV: "development" }), false);
  assert.equal(isCodeAgentEnabled({ NODE_ENV: "development", CODE_AGENT_ENABLED: "1" }), true);
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    let status;
    let payload;
    requireCodeAgentEnabled(
      {},
      {
        status(n) {
          status = n;
          return this;
        },
        json(value) {
          payload = value;
          return this;
        },
      },
      () => assert.fail("a production request reached the code-agent handler")
    );
    assert.equal(status, 403);
    assert.equal(payload.code, "CODE_AGENT_DISABLED");
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
});

test("all chatbot workspace and repository routes require the production guard", () => {
  const routes = [
    ["patches.ts", "git-push"],
    ["registerChatbotPatchApplyRoutes.ts", "apply-patch"],
    ["registerChatbotPatchApplyRoutes.ts", "revert-patch/:id"],
    ["registerChatbotPatchApplyRoutes.ts", "patch-history"],
    ["github-settings.ts", "github-settings"],
  ];
  for (const [file, path] of routes) {
    const source = readFileSync(new URL("../server/routes/chatbot/" + file, import.meta.url), "utf8");
    const matching = source.split('"/api/chatbot/' + path + '",').slice(1);
    assert.equal(matching.length, path === "github-settings" ? 2 : 1);
    for (const handler of matching) {
      assert.match(handler, /^\s*requireAuth,\s*requireCodeAgentEnabled,/);
    }
  }
});

test("production code intents stop before assistant file reads", () => {
  const source = readFileSync(new URL("../server/runChatWithProviders.ts", import.meta.url), "utf8");
  const guard = source.indexOf("effectiveChatIntent(classifiedIntent, access, isCodeAgentEnabled())");
  assert.ok(guard >= 0 && guard < source.indexOf('if (intent === "code_read")'));
  const access = readFileSync(new URL("../server/chat/chatAccess.ts", import.meta.url), "utf8");
  assert.match(
    access,
    /if \(\(classified === "code_read" \|\| classified === "code_edit"\) && !\(codeAgentEnabled && access\.codeAgent\)\)/
  );
});
