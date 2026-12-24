import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as Rollout from "../server/services/remoteSupportRollout";
import type * as Runtime from "../server/services/remote-support-runtime/remoteSupportRuntime";

const flags = {
  screenFeedEnabled: true,
  fastScreenFeed: true,
  remoteControl: true,
  keyboardControl: true,
  sensitiveActionProtection: true,
};
/** Start the module as a server process would, with these settings. */
const boot = async (
  env: Record<string, string> = {}
): Promise<typeof Rollout & Pick<typeof Runtime, "updateRemoteSupportFlags">> => {
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  vi.resetModules();
  const rollout = await import("../server/services/remoteSupportRollout");
  const { updateRemoteSupportFlags } = await import("../server/services/remote-support-runtime/remoteSupportRuntime");
  updateRemoteSupportFlags(flags, "test");
  return { ...rollout, updateRemoteSupportFlags };
};
const developer = { companyId: 4, controllerUserId: "dev", controllerRole: "Developer" };
const owner = { companyId: 4, controllerUserId: "own", controllerRole: "Owner" };

describe("remote support rollout", () => {
  beforeEach(() => vi.stubEnv("REMOTE_SUPPORT_ROLLOUT_STAGE", undefined));
  afterEach(() => vi.unstubAllEnvs());

  it("starts open in production and disabled anywhere else", async () => {
    const production = await boot({ NODE_ENV: "production" });
    expect(production.getRemoteSupportRolloutSnapshot()).toMatchObject({
      stage: "general",
      canaryCompanyIds: [],
      updatedBy: "system",
    });
    expect((await boot({ NODE_ENV: "test" })).getRemoteSupportRolloutSnapshot().stage).toBe("disabled");
  });
  it("reads the stage and lists of a production server and ignores unusable values", async () => {
    const canary = await boot({
      NODE_ENV: "production",
      REMOTE_SUPPORT_ROLLOUT_STAGE: " Canary ",
      REMOTE_SUPPORT_CANARY_COMPANY_IDS: "9,4,x,-1,4",
      REMOTE_SUPPORT_INTERNAL_CONTROLLER_USER_IDS: " b , a ,,a",
    });
    expect(canary.getRemoteSupportRolloutSnapshot()).toMatchObject({
      stage: "canary",
      canaryCompanyIds: [4, 9],
      internalControllerUserIds: ["a", "b"],
      readiness: { blockers: [] },
    });
    expect(canary.evaluateRemoteSupportRollout(owner).allowed).toBe(true);
    expect(canary.evaluateRemoteSupportRollout({ ...owner, companyId: 5 }).code).toBe(
      "REMOTE_SUPPORT_CANARY_COMPANY_REQUIRED"
    );
    const unknown = await boot({ NODE_ENV: "production", REMOTE_SUPPORT_ROLLOUT_STAGE: "everyone" });
    expect(unknown.getRemoteSupportRolloutSnapshot().stage).toBe("disabled");
  });
  it("explains what an empty cohort means", async () => {
    const rollout = await boot();
    expect(rollout.updateRemoteSupportRollout({ stage: "canary" }, " ")).toMatchObject({
      updatedBy: "unknown",
      readiness: { ready: false, blockers: ["canary-company-list-empty"] },
    });
    expect(rollout.updateRemoteSupportRollout({ stage: "internal" }, "ann").readiness).toMatchObject({
      ready: true,
      warnings: ["internal-rollout-developer-only"],
    });
    expect(rollout.evaluateRemoteSupportRollout(developer).allowed).toBe(true);
    expect(rollout.evaluateRemoteSupportRollout(owner).code).toBe("REMOTE_SUPPORT_INTERNAL_ONLY");
    rollout.updateRemoteSupportFlags({ screenFeedEnabled: false, keyboardControl: false }, "test");
    expect(rollout.getRemoteSupportRolloutSnapshot().readiness).toMatchObject({
      blockers: expect.arrayContaining(["screen-feed-disabled"]),
      warnings: expect.arrayContaining(["keyboard-control-runtime-disabled"]),
    });
    expect(rollout.evaluateRemoteSupportRollout(developer).code).toBe("REMOTE_SUPPORT_NOT_READY");
  });
  it("refuses an unknown company or controller and a rolled back rollout", async () => {
    const rollout = await boot();
    rollout.updateRemoteSupportRollout({ stage: "general" }, "ann");
    for (const bad of [{ companyId: 0 }, { companyId: "x" }, { controllerUserId: null }])
      expect(rollout.evaluateRemoteSupportRollout({ ...owner, ...bad }).code).toBe(
        "REMOTE_SUPPORT_ROLLOUT_CONTEXT_INVALID"
      );
    expect(rollout.evaluateRemoteSupportRollout({ ...owner, controllerRole: undefined }).allowed).toBe(true);
    expect(() => rollout.assertRemoteSupportRolloutEligible(owner)).not.toThrow();
    expect(rollout.rollbackRemoteSupportRollout(" ")).toMatchObject({ stage: "disabled", updatedBy: "unknown" });
    expect(() => rollout.assertRemoteSupportRolloutEligible(owner)).toThrow(
      expect.objectContaining({
        code: "REMOTE_SUPPORT_ROLLOUT_DISABLED",
        statusCode: 409,
        name: "RemoteSupportRolloutError",
      })
    );
  });
});
