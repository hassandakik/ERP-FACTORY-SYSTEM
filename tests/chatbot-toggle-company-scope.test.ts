/**
 * PATCH /api/users/:userId/chatbot (server/routes/chatbot/alerts.ts).
 *
 * Pinned: an Admin or Owner toggles the chatbot only for users with a role in
 * their own company; a user of another company answers like a missing one and
 * is not changed. Developers manage every user.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function outsider(w: FactoryWorld) {
  const other = await w.one(
    `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
    [`${w.tag}CB`]
  );
  const [user] = await w.q<{ id: string }>(
    `INSERT INTO users (username, password, active, chatbot_enabled) VALUES ($1, 'x', TRUE, FALSE) RETURNING id`,
    [`${w.tag}-outsider`]
  );
  await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Staff')`, [user.id, other]);
  return user.id;
}

/** Change the world's role and refresh the session's cached role. */
async function asRole(w: FactoryWorld, role: string) {
  await w.setRole(role);
  expect((await w.agent.post("/api/auth/set-company").send({ companyId: w.companyId })).status).toBe(200);
}

const chatbotEnabled = async (w: FactoryWorld, userId: string) =>
  (await w.q<{ on: boolean }>(`SELECT chatbot_enabled AS on FROM users WHERE id = $1`, [userId]))[0].on;

describe("PATCH /api/users/:userId/chatbot", () => {
  it("lets an Admin toggle users of their own company only", async () => {
    await withFactoryWorld(async (w) => {
      await asRole(w, "Admin");
      const foreignUser = await outsider(w);

      const foreign = await w.agent.patch(`/api/users/${foreignUser}/chatbot`).send({ enabled: true });
      expect([foreign.status, foreign.body.message]).toEqual([404, "User not found"]);
      expect(await chatbotEnabled(w, foreignUser)).toBe(false);

      const own = await w.agent.patch(`/api/users/${w.userId}/chatbot`).send({ enabled: true });
      expect(own.status).toBe(200);
      expect(await chatbotEnabled(w, w.userId)).toBe(true);
    });
  });

  it("lets a Developer toggle any user", async () => {
    await withFactoryWorld(async (w) => {
      await asRole(w, "Developer");
      const foreignUser = await outsider(w);
      const res = await w.agent.patch(`/api/users/${foreignUser}/chatbot`).send({ enabled: true });
      expect(res.status).toBe(200);
      expect(await chatbotEnabled(w, foreignUser)).toBe(true);
    });
  });
});
