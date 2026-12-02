/**
 * Presence updates over HTTP: a heartbeat refreshes the user's presence row
 * silently, while a route change is also logged and broadcasts one presence
 * invalidation scoped to the session company. Broadcasting is stubbed.
 */
import { afterAll, describe, expect, it, vi } from "vitest";

const ws = vi.hoisted(() => ({ broadcast: vi.fn() }));
vi.mock("../server/wsServer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../server/wsServer")>()),
  broadcast: ws.broadcast,
}));

import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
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
});
