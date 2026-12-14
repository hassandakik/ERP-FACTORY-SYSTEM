/**
 * Presence updates over HTTP: a heartbeat refreshes the user's presence row
 * silently, while a route change is also logged and broadcasts one presence
 * invalidation scoped to the session company; history is shown only to
 * support roles inside the selected company, and stale rows are pruned by the
 * maintenance sweep, not by requests. Broadcasting is stubbed.
 */
import { afterAll, describe, expect, it, vi } from "vitest";

const ws = vi.hoisted(() => ({ broadcast: vi.fn() }));
vi.mock("../server/wsServer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../server/wsServer")>()),
  broadcast: ws.broadcast,
}));

import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { pruneStalePresence, pruneUserActivityHistory } from "../server/services/presenceMaintenance";
import { closeTestServer } from "./setup";

afterAll(() => closeTestServer());

describe("user presence updates", () => {
  it("keeps heartbeats silent and broadcasts route changes to the session company", () =>
    withFactoryWorld(async (world) => {
      const presenceRoute = async () =>
        (
          await world.q<{ current_route: string }>(
            `SELECT current_route FROM user_presence WHERE user_id = $1 ORDER BY last_seen DESC LIMIT 1`,
            [world.userId]
          )
        )[0]?.current_route;
      const presenceBroadcasts = () =>
        ws.broadcast.mock.calls.filter(([message]) => (message as { topics?: string[] }).topics?.includes("presence"));
      ws.broadcast.mockClear();

      const heartbeat = await world.agent.patch("/api/user-presence").send({ route: "/stock", type: "heartbeat" });
      expect(heartbeat.status, heartbeat.text).toBe(204);
      await vi.waitFor(async () => expect(await presenceRoute()).toBe("/stock"));
      expect(presenceBroadcasts()).toEqual([]);

      const moved = await world.agent.patch("/api/user-presence").send({ route: "/vouchers", type: "route_change" });
      expect(moved.status, moved.text).toBe(204);
      await vi.waitFor(() => expect(presenceBroadcasts()).toHaveLength(1));
      expect(presenceBroadcasts()[0]).toEqual([
        { type: "invalidate", topics: ["presence"] },
        { companyId: world.companyId },
      ]);
      expect(await presenceRoute()).toBe("/vouchers");
      const logged = await world.q(`SELECT route FROM user_activity_log WHERE user_id = $1`, [world.userId]);
      expect(logged).toEqual([{ route: "/vouchers" }]);
    }));

  it("returns unique active display names and latest company across companies only to system administrators", () =>
    withFactoryWorld(async (world) => {
      const otherName = `${world.tag}X`;
      const otherCompany = await world.one(
        `INSERT INTO companies (code, name, company_type, base_currency)
         VALUES ($1::varchar, $1::text, 'erp', 'USD') RETURNING id`,
        [otherName]
      );
      const prefix = world.tag.toLowerCase();
      const seedUser = async (suffix: string, active = true) => {
        const [user] = await world.q<{ id: string }>(
          "INSERT INTO users (username, password, active) VALUES ($1, 'x', $2) RETURNING id",
          [`${prefix}_${suffix}`, active]
        );
        return user.id;
      };
      const session = (id: string, suffix: string, companyId: number, age: number, role = "Normal User") =>
        world.q(
          `INSERT INTO user_presence (session_id, user_id, username, company_id, company_name, role, last_seen)
           VALUES ($1, $2, 'cached username', $3, 'cached company', $4, now() - $5::int * interval '1 second')`,
          [`${world.tag}-${suffix}`, id, companyId, role, age]
        );

      const duplicate = await seedUser("duplicate");
      const local = await seedUser("local");
      const unnamed = await seedUser("unnamed");
      const sameName = await seedUser("same_name");
      const stale = await seedUser("stale");
      const disabled = await seedUser("disabled", false);
      const developer = await seedUser("developer");
      await world.q(
        "INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Developer')",
        [developer, otherCompany]
      );
      const profile = (id: string, companyId: number, name: string) =>
        world.q(
          "INSERT INTO factory_user_profiles (user_id, company_id, display_name) VALUES ($1, $2, $3)",
          [id, companyId, name]
        );
      await profile(world.userId, world.companyId, "Self");
      await profile(duplicate, world.companyId, "Old Name");
      await profile(duplicate, otherCompany, "Actual Name");
      // A placeholder in the active company must not hide a real name elsewhere.
      await profile(local, world.companyId, "  uSeR  ");
      await profile(local, otherCompany, "Fallback Name");
      // If all profiles are blank or placeholders, do not return a username.
      await profile(unnamed, world.companyId, "   ");
      await profile(unnamed, otherCompany, "User");
      await profile(sameName, otherCompany, "Actual Name");
      await session(duplicate, "old", world.companyId, 60);
      await session(duplicate, "latest", otherCompany, 10);
      await session(local, "local", world.companyId, 15);
      await session(unnamed, "unnamed", otherCompany, 10);
      await session(sameName, "same-name", otherCompany, 10);
      await session(stale, "stale", otherCompany, 600);
      await session(disabled, "disabled", otherCompany, 5);
      await session(developer, "developer", otherCompany, 5, "Developer");

      const summary = await world.agent.get("/api/user-presence?view=global-summary");
      expect(summary.status, summary.text).toBe(200);
      expect(summary.headers["cache-control"]).toContain("no-store");
      const fixtureRows = summary.body.filter(
        (row: { name: string | null; companyName: string }) =>
          [world.tag, otherName].includes(row.companyName) && row.name !== "Self"
      );
      expect(fixtureRows).toEqual([
        { name: null, companyName: otherName },
        { name: "Actual Name", companyName: otherName },
        { name: "Actual Name", companyName: otherName },
        { name: "Fallback Name", companyName: world.tag },
      ]);

      const manager = await world.agentFor("Manager");
      expect((await manager.get("/api/user-presence?view=global-summary")).status).toBe(403);
      // The existing company-scoped Watch list remains accessible to managers.
      expect((await manager.get("/api/user-presence")).status).toBe(200);
    }));

  it("leaves stale-row pruning to maintenance: an update does not delete other sessions", () =>
    withFactoryWorld(async (world) => {
      await world.q(
        `INSERT INTO user_presence (session_id, user_id, username, current_route, company_id, last_seen)
         VALUES ($1, $2, $3, '/old', $4, now() - interval '1 hour')`,
        [`${world.tag}-stale`, world.userId, world.username, world.companyId]
      );
      const res = await world.agent.patch("/api/user-presence").send({ route: "/stock", type: "route_change" });
      expect(res.status).toBe(204);
      await vi.waitFor(async () =>
        expect(
          await world.q(`SELECT 1 FROM user_activity_log WHERE user_id = $1 AND route = '/stock'`, [world.userId])
        ).toHaveLength(1)
      );
      const stale = await world.q(`SELECT 1 FROM user_presence WHERE session_id = $1`, [`${world.tag}-stale`]);
      expect(stale).toHaveLength(1);
    }));

  it("shows a user's activity only to support roles, only inside the selected company", () =>
    withFactoryWorld(async (world) => {
      const otherCompany = await world.one(
        `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'USD') RETURNING id`,
        [`${world.tag}X`]
      );
      const person = async (suffix: string, companyId: number) => {
        const [user] = await world.q<{ id: string }>(
          `INSERT INTO users (username, password) VALUES ($1, 'x') RETURNING id`,
          [`${world.tag.toLowerCase()}_${suffix}`]
        );
        await world.q(
          `INSERT INTO user_presence (session_id, user_id, username, current_route, company_id, last_seen)
           VALUES ($1, $2, $3, '/pos', $4, now())`,
          [`${world.tag}-${suffix}`, user.id, suffix, companyId]
        );
        return String(user.id);
      };
      const cashier = await person("cashier", world.companyId);
      const outsider = await person("outsider", otherCompany);
      await world.q(
        `INSERT INTO user_activity_log (user_id, username, company_id, route)
         VALUES ($1, 'cashier', $2, '/pos/sale'), ($1, 'cashier', $3, '/elsewhere')`,
        [cashier, world.companyId, otherCompany]
      );

      const history = await world.agent.get(`/api/user-presence/${cashier}/activity`);
      expect(history.status, history.text).toBe(200);
      expect(history.body.map((row: { route: string }) => row.route)).toEqual(["/pos/sale"]);
      // Another company's user answers like a missing one, so ids cannot be probed.
      expect((await world.agent.get(`/api/user-presence/${outsider}/activity`)).status).toBe(404);

      const accountant = await world.agentFor("Accountant");
      expect((await accountant.get(`/api/user-presence/${cashier}/activity`)).status).toBe(403);
    }));
});

describe("presence maintenance", () => {
  it("drops stale presence rows and keeps each user's recent activity bounded", () =>
    withFactoryWorld(async (world) => {
      await world.q(
        `INSERT INTO user_presence (session_id, user_id, username, current_route, company_id, last_seen)
         VALUES ($1, $3, $4, '/a', $5, now() - interval '10 minutes'), ($2, $3, $4, '/b', $5, now())`,
        [`${world.tag}-stale`, `${world.tag}-fresh`, world.userId, world.username, world.companyId]
      );
      // 205 recent rows for this user, plus one older than the 30-day retention.
      await world.q(
        `INSERT INTO user_activity_log (user_id, username, company_id, route, occurred_at)
         SELECT $1, $2, $3, '/r' || n, now() - n * interval '1 second' FROM generate_series(1, 205) AS n`,
        [world.userId, world.username, world.companyId]
      );
      await world.q(
        `INSERT INTO user_activity_log (user_id, username, company_id, route, occurred_at)
         VALUES ($1, $2, $3, '/ancient', now() - interval '40 days')`,
        [world.userId, world.username, world.companyId]
      );

      await pruneStalePresence();
      await pruneUserActivityHistory();

      const sessions = await world.q(`SELECT session_id FROM user_presence WHERE session_id LIKE $1 ORDER BY 1`, [
        `${world.tag}-%`,
      ]);
      expect(sessions).toEqual([{ session_id: `${world.tag}-fresh` }]);
      const kept = await world.q<{ n: number; oldest: string }>(
        `SELECT count(*)::int AS n, (array_agg(route ORDER BY occurred_at))[1] AS oldest
           FROM user_activity_log WHERE user_id = $1`,
        [world.userId]
      );
      expect(kept[0]).toEqual({ n: 200, oldest: "/r200" });
    }));
});
