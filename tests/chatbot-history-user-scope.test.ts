/**
 * The assistant's conversation context belongs to the signed-in user in the
 * active company.
 *
 * The chat widget keeps its session ID in the browser's local storage, so
 * everyone who signs in on a shared office or shop computer sends the same
 * session ID. The context the assistant receives (and can repeat in its
 * reply) must therefore never include another user's turns, nor the same
 * user's turns in another company, even under the same session ID.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

const seen = vi.hoisted(() => ({ histories: [] as { role: string; content: string }[][] }));

vi.mock("../server/chatService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../server/chatService")>();
  return {
    ...actual,
    chat: vi.fn(async (_message: string, _companyId: number, history: { role: string; content: string }[]) => {
      seen.histories.push(history);
      return { response: "ok" };
    }),
  };
});

const SESSION = "session_shared_browser";

describe("assistant conversation context", () => {
  beforeEach(() => {
    seen.histories.length = 0;
  });

  it("holds only the signed-in user's turns in the active company", () =>
    withFactoryWorld(async (w) => {
      const other = await w.agentFor("Admin");
      await w.q(`UPDATE users SET chatbot_enabled = true WHERE username LIKE $1`, [`${w.tag.toLowerCase()}_%`]);
      // Every row in the rolled-back transaction shares one now(); stamp the
      // earlier turns in insertion order so "most recent" is well defined.
      const send = async (agent: typeof w.agent, message: string) => {
        await w.q(
          `UPDATE chat_messages m SET created_at = now() - interval '1 hour' + ordered.n * interval '1 second'
             FROM (SELECT id, row_number() OVER (ORDER BY id) AS n FROM chat_messages WHERE session_id = $1) ordered
            WHERE m.id = ordered.id`,
          [SESSION]
        );
        return agent.post("/api/chatbot/message").send({ message, sessionId: SESSION });
      };

      // The first user's conversation on the shared browser.
      expect((await send(w.agent, "first user secret A")).status).toBe(200);
      expect((await send(w.agent, "first user secret B")).status).toBe(200);

      // The same user's earlier turn in another company, under the same session ID.
      const otherCompany = await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'USD') RETURNING id`,
        [`${w.tag}X`]
      );
      await w.q(
        `INSERT INTO chat_messages (company_id, user_id, role, content, session_id) VALUES ($1, $2, 'user', $3, $4)`,
        [otherCompany, w.userId, "other company secret", SESSION]
      );

      // A second user signs in on the same browser.
      expect((await send(other, "second user question")).status).toBe(200);
      const secondUserContext = seen.histories.at(-1) ?? [];
      expect(secondUserContext.map((turn) => turn.content)).toEqual([]);

      // The first user, back in their own company, sees their own turns only.
      expect((await send(w.agent, "first user follow-up")).status).toBe(200);
      const firstUserContext = (seen.histories.at(-1) ?? []).map((turn) => turn.content);
      expect(firstUserContext).toContain("first user secret A");
      expect(firstUserContext).toContain("first user secret B");
      expect(firstUserContext).not.toContain("second user question");
      expect(firstUserContext).not.toContain("other company secret");
    }));
});
