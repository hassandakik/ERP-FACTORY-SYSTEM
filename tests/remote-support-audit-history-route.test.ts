/**
 * GET /api/screen-feed/control/audit returns the permanent remote-support audit
 * history of the caller's company only. The permission each remote-support route
 * requires (view, mouse, keyboard, audit) is pinned against the live stack by
 * tests/route-access-manifest.test.ts.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("remote support audit history", () => {
  it("lists only the company's remote_support_sessions rows", async () => {
    await withFactoryWorld(async (world) => {
      const otherCompanyId = await world.one(
        `INSERT INTO companies (code, name, company_type) VALUES ($1::varchar, $1::text, 'erp') RETURNING id`,
        [`RSA${world.tag}`.slice(0, 18)]
      );
      const row = (companyId: number, table: string, action: string) =>
        world.q(
          `INSERT INTO audit_log (company_id, user_id, username, action, table_name, record_identifier, created_at)
           VALUES ($1, $2, 'support', $3, $4, $3, NOW())`,
          [companyId, world.userId, action, table]
        );
      await row(world.companyId, "remote_support_sessions", `watch-${world.tag}`);
      await row(world.companyId, "vouchers", `voucher-${world.tag}`);
      await row(otherCompanyId, "remote_support_sessions", `foreign-${world.tag}`);

      const res = await world.agent.get("/api/screen-feed/control/audit").query({ search: world.tag });
      expect(res.status, res.text).toBe(200);
      expect(res.headers["cache-control"]).toBe("no-store");
      expect(res.body.logs.map((log: { action: string }) => log.action)).toEqual([`watch-${world.tag}`]);
      expect(res.body.logs[0]).toMatchObject({ companyId: world.companyId, tableName: "remote_support_sessions" });
      expect(res.body.total).toBe(1);
    });
  });
});
