/**
 * Three small admin surfaces: factory waste entries and the dashboard that
 * adds them up, what a supervisor sees of a colleague's session, and the
 * staged release of remote support.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { resetRemoteSupportRolloutForTests } from "../server/services/remoteSupportRollout";
import { rowInserter } from "./helpers/insertRow";
import { call, expectReplies, ok } from "./helpers/routeReplies";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

const DAY = "2026-03-10";

describe("factory waste", () => {
  it("records what was thrown away, lists a period, and adds it up on the dashboard", async () => {
    await withFactoryWorld(async (w) => {
      const developer = { agent: await w.agentFor("Developer") };
      const [{ user_id: userId }] = await w.q<{ user_id: string }>(
        "SELECT user_id FROM user_company_roles WHERE company_id = $1 AND role = 'Developer'",
        [w.companyId]
      );
      const url = "/api/factory/waste";
      const insert = rowInserter(w.one);
      const company_id = w.companyId;
      const supplierId = await insert("factory_suppliers", { company_id, name: "Mill" });
      const containerId = await insert("factory_containers", { company_id, container_number: "MSKU1234565" });
      const mixBatchId = await insert("factory_mix_batches", {
        company_id,
        batch_code: "M1",
        batch_number: "M1",
        batch_date: DAY,
        total_weight_kg: "10",
      });
      const plain = await ok(developer, "post", url, { date: DAY, kgWaste: 2.5 });
      expect(plain).toMatchObject({
        companyId: company_id,
        kgWaste: "2.500",
        createdBy: userId,
        mixBatchId: null,
        supplierId: null,
        containerId: null,
        wasteType: null,
        reason: null,
      });
      const full = { mixBatchId, supplierId, containerId, wasteType: "wet", reason: "Rain" };
      expect(await ok(developer, "post", url, { ...full, date: "2026-03-12", kgWaste: "4" })).toMatchObject(full);
      await ok(developer, "post", url, { date: DAY, kgWaste: "1.5", wasteType: "wet" });
      const kg = async (query: string) =>
        (await ok(developer, "get", `${url}${query}`)).map((row: { kgWaste: string }) => row.kgWaste);
      expect(await kg("")).toEqual(["4.000", "1.500", "2.500"]);
      expect(await kg(`?to=${DAY}`)).toEqual(["1.500", "2.500"]);
      expect(await kg("?from=2026-03-11")).toEqual(["4.000"]);
      for (const kgWaste of [undefined, null, "", "heavy"])
        await expectReplies(developer, [["post", url, { date: DAY, kgWaste }, 400, "Invalid quantity"]]);
      await expectReplies(developer, [["post", url, { kgWaste: 1 }, 400, "Date is required"]]);
      const dashboard = await ok(developer, "get", `/api/factory/dashboard?date=${DAY}`);
      expect(JSON.stringify(dashboard)).toContain('"wasteType":"OTHER"');
      expect(JSON.stringify(dashboard)).toContain('"wasteType":"WET"');
    });
  });
});

describe("a colleague's session", () => {
  it("shows where they are now to their own supervisors, and repairs a missing company name", async () => {
    await withFactoryWorld(async (w) => {
      const [{ name }] = await w.q<{ name: string }>("SELECT name FROM companies WHERE id = $1", [w.companyId]);
      const url = `/api/user-presence/${w.userId}`;
      expect((await call(w, "patch", "/api/user-presence", { route: "/stock", type: "route_change" })).status).toBe(
        204
      );
      const seen = async () =>
        w.q("SELECT company_name, current_route FROM user_presence WHERE user_id = $1", [w.userId]);
      await vi.waitFor(async () => expect(await seen()).toEqual([{ company_name: name, current_route: "/stock" }]));
      for (const role of ["Admin", "Developer"]) {
        const agent = await w.agentFor(role);
        const now = await ok({ agent }, "get", url);
        expect(now).toMatchObject({ username: w.username, currentRoute: "/stock", companyId: w.companyId });
        expect(Date.parse(now.lastSeen)).not.toBeNaN();
        const [visit] = await ok({ agent }, "get", `${url}/activity`);
        expect(visit).toMatchObject({ route: "/stock", companyName: name });
      }
      const clerk = { agent: await w.agentFor("Normal User") };
      await expectReplies(clerk, [
        ["get", url, null, 403, "Access denied."],
        ["get", `${url}/activity`, null, 403, "Access denied."],
      ]);
      await w.q("UPDATE user_presence SET last_seen = now() - interval '1 hour' WHERE user_id = $1", [w.userId]);
      const developer = { agent: await w.agentFor("Developer") };
      expect(await ok(developer, "get", url)).toBeNull();
    });
  });
});

describe("the release of remote support", () => {
  const url = "/api/screen-feed/admin/rollout";
  afterEach(() => resetRemoteSupportRolloutForTests());

  it("is widened only by a developer who has just confirmed the password, and can be pulled back at once", async () => {
    await withFactoryWorld(async (w) => {
      await expectReplies(w, [
        ["get", url, null, 403, "Developer access required."],
        ["patch", url, {}, 403, "Developer access required."],
        ["post", `${url}/rollback`, {}, 403, "Developer access required."],
      ]);
      const developer = { agent: await w.agentFor("Developer") };
      await expectReplies(developer, [
        ["patch", url, { stage: "everyone" }, 400, "Invalid remote support rollout stage."],
        ["patch", url, { stage: "general" }, 403, "Confirm your password before enabling remote support rollout."],
      ]);
      const before = (await ok(developer, "get", url)).rollout;
      expect(before).toMatchObject({ stage: "disabled", canaryCompanyIds: [] });
      const lists = await ok(developer, "patch", url, {
        stage: "disabled",
        canaryCompanyIds: "9, 3,x",
        internalControllerUserIds: ["b", "a", "a"],
      });
      expect(lists.rollout).toMatchObject({
        stage: "disabled",
        canaryCompanyIds: [3, 9],
        internalControllerUserIds: ["a", "b"],
        revision: before.revision + 1,
      });
      expect(lists.rollout.updatedBy).toMatch(/_u1$/);
      await ok(developer, "post", "/api/auth/confirm-password", { password: "rolledback-pass-123" });
      const canary = await ok(developer, "patch", url, { stage: " Canary " });
      expect(canary).toMatchObject({ rollout: { stage: "canary", canaryCompanyIds: [3, 9] }, stoppedSessions: 0 });
      expect((await ok(developer, "patch", url, { canaryCompanyIds: null })).rollout).toMatchObject({
        stage: "canary",
        canaryCompanyIds: [],
      });
      const pulled = await ok(developer, "post", `${url}/rollback`, {});
      expect(pulled.rollout.stage).toBe("disabled");
    });
  });
});
