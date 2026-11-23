/**
 * Reads of the company WhatsApp account (chat list and connection state):
 * GET /api/whatsapp/chats, /chats/pos, /instance-state/main, /instance-state/pos.
 *
 * Pinned: a role without WhatsApp settings or send access is refused (403)
 * before the account is contacted; Admin and Owner get through the guard
 * (no credentials are configured in the test database, so the handler answers
 * on its own terms, never 403).
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const ROUTES = [
  "/api/whatsapp/chats",
  "/api/whatsapp/chats/pos",
  "/api/whatsapp/instance-state/main",
  "/api/whatsapp/instance-state/pos",
];

/** Change the world's role and refresh the session's cached role. */
async function asRole(w: FactoryWorld, role: string) {
  await w.setRole(role);
  expect((await w.agent.post("/api/auth/set-company").send({ companyId: w.companyId })).status).toBe(200);
}

describe("WhatsApp account reads", () => {
  it("refuses a role with no WhatsApp settings or send access", async () => {
    await withFactoryWorld(async (w) => {
      await asRole(w, "Normal User");
      for (const route of ROUTES) {
        const res = await w.agent.get(route);
        expect(res.status, route).toBe(403);
      }
    });
  });

  it("lets Admin and Owner through the guard", async () => {
    for (const role of ["Admin", "Owner"]) {
      await withFactoryWorld(async (w) => {
        await asRole(w, role);
        for (const route of ROUTES) {
          const res = await w.agent.get(route);
          expect(res.status, `${role} ${route}`).not.toBe(403);
        }
      });
    }
  });
});
