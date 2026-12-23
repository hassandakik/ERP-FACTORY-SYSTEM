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
import { describe, expect, it } from "vitest";

import { getConversationHistoryForAI } from "../server/chat/persistence";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

const SESSION = "session_shared_browser";

describe("assistant conversation context", () => {
  it("holds only the signed-in user's turns in the active company", () =>
    withFactoryWorld(async (w) => {
      const created = await w.q<{ id: string }>(
        `INSERT INTO users (username, password) VALUES ($1, 'unused') RETURNING id`,
        [`${w.tag.toLowerCase()}_second`]
      );
      const secondUserId = String(created[0].id);
      const otherCompany = await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency)
         VALUES ($1::varchar, $1::text, 'erp', 'USD') RETURNING id`,
        [`${w.tag}X`]
      );
      // Every row in the rolled-back transaction shares one now(); give each
      // turn its own time so "most recent" is well defined.
      let second = 0;
      const turn = (companyId: number, userId: string, content: string) =>
        w.q(
          `INSERT INTO chat_messages (company_id, user_id, role, content, session_id, created_at)
           VALUES ($1, $2, 'user', $3, $4, now() - interval '1 hour' + $5 * interval '1 second')`,
          [companyId, userId, content, SESSION, ++second]
        );

      await turn(w.companyId, w.userId, "first user secret A");
      await turn(w.companyId, w.userId, "first user secret B");
      await turn(otherCompany, w.userId, "other company secret");
      await turn(w.companyId, secondUserId, "second user question");

      const contents = async (userId: string, companyId: number) =>
        (await getConversationHistoryForAI(SESSION, userId, companyId, 10)).map((t) => t.content);

      // A second user on the same browser starts with only their own turn.
      expect(await contents(secondUserId, w.companyId)).toEqual(["second user question"]);
      // The first user, in their own company, sees their own turns in order.
      expect(await contents(w.userId, w.companyId)).toEqual(["first user secret A", "first user secret B"]);
      // The same user in the other company sees only that company's turn.
      expect(await contents(w.userId, otherCompany)).toEqual(["other company secret"]);
      // The limit keeps the most recent turns.
      expect(await getConversationHistoryForAI(SESSION, w.userId, w.companyId, 1)).toEqual([
        { role: "user", content: "first user secret B" },
      ]);
    }));
});
