/**
 * The V8 production gate in front of Historical Replay apply
 * (server/routes/factory/raw-stock/historicalReplayPhase8ReadinessRoutes.ts):
 * Prepare only issues a second, signed apply authorization when the release
 * control is configured, and Apply refuses unless that authorization matches
 * the company, user, release, algorithm and exact confirmation token.
 */
import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { STALE_COSTS, readStaleReplayCosts, seedStaleReplaySupplier } from "./helpers/historicalReplayFixture";
import { REPLAY_ALGORITHM_VERSION } from "../server/services/factory/historicalCostReplay";
import { signRepairToken } from "../server/services/factory/repairToken";
import {
  HISTORICAL_REPLAY_APPLY_MODE_ENV,
  HISTORICAL_REPLAY_APPLY_MODE_VALUE,
  HISTORICAL_REPLAY_RELEASE_ID_ENV,
  historicalReplayReadinessVersion,
} from "../server/services/factory/historical-replay/productionReadinessV8";

const APPLY = "/api/factory/raw-stock/recalc/historical-replay/apply";
const RELEASE = "v8-authorization-release";
const KEYS = [HISTORICAL_REPLAY_APPLY_MODE_ENV, HISTORICAL_REPLAY_RELEASE_ID_ENV];
const saved: Record<string, string | undefined> = {};

function enableApply() {
  process.env[HISTORICAL_REPLAY_APPLY_MODE_ENV] = HISTORICAL_REPLAY_APPLY_MODE_VALUE;
  process.env[HISTORICAL_REPLAY_RELEASE_ID_ENV] = RELEASE;
}

beforeEach(() => {
  for (const key of KEYS) saved[key] = process.env[key];
});

afterEach(() => {
  for (const key of KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

async function prepare(world: FactoryWorld) {
  const seeded = await seedStaleReplaySupplier(world.client, world.companyId);
  const res = await world.agent.post(APPLY).send({ supplierIds: [seeded.supplierId] });
  expect(res.status, res.text).toBe(200);
  return { seeded, body: res.body };
}

function authorization(world: FactoryWorld, confirmationToken: string, overrides: Record<string, unknown> = {}) {
  const issuedAt = Date.now();
  return signRepairToken({
    kind: "HISTORICAL_REPLAY_V8_APPLY_AUTHORIZATION",
    companyId: world.companyId,
    userId: world.userId,
    releaseId: RELEASE,
    algorithmVersion: REPLAY_ALGORITHM_VERSION,
    readinessVersion: historicalReplayReadinessVersion(),
    confirmationTokenHash: crypto.createHash("sha256").update(confirmationToken).digest("hex"),
    issuedAt,
    expiresAt: issuedAt + 60_000,
    ...overrides,
  });
}

describe("historical replay V8 apply authorization", () => {
  it("issues no apply authorization and refuses apply while the release control is off", async () => {
    for (const key of KEYS) delete process.env[key];
    await withFactoryWorld(async (world) => {
      const { seeded, body } = await prepare(world);
      expect(body.applyAuthorizationToken).toBeUndefined();
      expect(body.productionReadiness).toMatchObject({ phase: "V8", readyForApplyAuthorization: false });

      const res = await world.agent.post(APPLY).send({ confirmationToken: body.confirmationToken });
      expect(res.status).toBe(503);
      expect(res.body.code).toBe("HISTORICAL_REPLAY_APPLY_DISABLED");
      expect(await readStaleReplayCosts(world.client, seeded)).toEqual(STALE_COSTS);
    });
  });

  it("binds the authorization to company, user, release, algorithm and the exact confirmation token", async () => {
    enableApply();
    await withFactoryWorld(async (world) => {
      const { seeded, body } = await prepare(world);
      expect(body).toMatchObject({
        productionReleaseId: RELEASE,
        productionReadiness: { readyForApplyAuthorization: true },
      });
      expect(typeof body.applyAuthorizationToken).toBe("string");
      const token = body.confirmationToken as string;

      const attempt = (extra: Record<string, unknown>) =>
        world.agent.post(APPLY).send({ confirmationToken: token, productionReleaseId: RELEASE, ...extra });
      const cases: Array<[Record<string, unknown>, number, string]> = [
        [
          { productionReleaseId: "another-release", applyAuthorizationToken: body.applyAuthorizationToken },
          409,
          "HISTORICAL_REPLAY_RELEASE_MISMATCH",
        ],
        [{}, 400, "HISTORICAL_REPLAY_APPLY_AUTHORIZATION_REQUIRED"],
        [{ applyAuthorizationToken: "not-a-token" }, 400, "HISTORICAL_REPLAY_APPLY_AUTHORIZATION_INVALID"],
        [
          { applyAuthorizationToken: authorization(world, token, { companyId: world.companyId + 1 }) },
          409,
          "HISTORICAL_REPLAY_APPLY_AUTHORIZATION_MISMATCH",
        ],
        [
          { applyAuthorizationToken: authorization(world, token, { userId: "someone-else" }) },
          409,
          "HISTORICAL_REPLAY_APPLY_AUTHORIZATION_MISMATCH",
        ],
        [
          { applyAuthorizationToken: authorization(world, token, { releaseId: "old-release" }) },
          409,
          "HISTORICAL_REPLAY_APPLY_AUTHORIZATION_MISMATCH",
        ],
        [
          { applyAuthorizationToken: authorization(world, token, { algorithmVersion: "OLD" }) },
          409,
          "HISTORICAL_REPLAY_APPLY_AUTHORIZATION_MISMATCH",
        ],
        [
          { applyAuthorizationToken: authorization(world, "a-different-confirmation") },
          409,
          "HISTORICAL_REPLAY_APPLY_AUTHORIZATION_MISMATCH",
        ],
      ];
      for (const [extra, status, code] of cases) {
        const res = await attempt(extra);
        expect(res.status, `${code}: ${res.text}`).toBe(status);
        expect(res.body.code).toBe(code);
      }
      expect(await readStaleReplayCosts(world.client, seeded)).toEqual(STALE_COSTS);

      const applied = await attempt({ applyAuthorizationToken: body.applyAuthorizationToken });
      expect(applied.status, applied.text).toBe(200);
      expect(applied.body).toMatchObject({ success: true, suppliersApplied: 1 });
    });
  });

  it("refuses apply from a role other than Admin or Developer", async () => {
    enableApply();
    await withFactoryWorld(async (world) => {
      const { body } = await prepare(world);
      const manager = await world.agentFor("Manager");
      const res = await manager.post(APPLY).send({
        confirmationToken: body.confirmationToken,
        productionReleaseId: RELEASE,
        applyAuthorizationToken: body.applyAuthorizationToken,
      });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("HISTORICAL_REPLAY_APPLY_ROLE_FORBIDDEN");
    });
  });
});
