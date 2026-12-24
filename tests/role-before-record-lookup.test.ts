/**
 * The access boundary checks a route's own requireRole before any policy looks
 * a record up. A refused role gets 403 whether or not the record exists, so it
 * cannot probe which companies or users exist; an allowed role still gets the
 * policy's answer.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

const MISSING_USER = "00000000-0000-4000-8000-000000000000";

describe("role check before record lookup", () => {
  it("refuses a disallowed role with 403 for missing and existing records alike", () =>
    withFactoryWorld(async (w) => {
      const viewer = await w.agentFor("View Only");
      for (const companyId of [w.companyId, 2_000_000_099]) {
        const res = await viewer.get(`/api/companies/${companyId}/member-ids`);
        expect(res.status).toBe(403);
        expect(res.body.code).toBe("ROLE_FORBIDDEN");
      }

      const manager = await w.agentFor("Manager");
      for (const userId of [w.userId, MISSING_USER]) {
        const res = await manager.delete(`/api/admin/users/${userId}/two-factor`).send({});
        expect(res.status).toBe(403);
        expect(res.body.code).toBe("ROLE_FORBIDDEN");
      }
    }));

  it("still lets an allowed role reach the policy's answer", () =>
    withFactoryWorld(async (w) => {
      const missing = await w.agent.delete(`/api/admin/users/${MISSING_USER}/two-factor`).send({});
      expect(missing.status).toBe(404);
      const members = await w.agent.get(`/api/companies/2000000099/member-ids`);
      expect(members.status).toBe(404);
    }));
});
