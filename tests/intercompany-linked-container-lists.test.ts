/**
 * A physical container traded Properties -> ERP stays owned by the Properties
 * company but appears in the destination ERP company's container lists, named
 * after its parent, through both list families (the plain list and the paged
 * lists), and only while the trade is active. Over HTTP on the intercompany
 * trade fixture in a rolled-back transaction.
 */
import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { createIntercompanyTradeWorld, type IntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { rolledBackApp } from "./helpers/rolledBackFactoryApp";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { cancelUnreceivedTrade } from "../server/services/intercompany/cancel";

const PASSWORD = "linked-container-list-pass";
let loginSeq = 0;

async function signIn(w: IntercompanyTradeWorld, companyId: number) {
  await w.q(`UPDATE users SET password = $1 WHERE id = $2`, [await bcrypt.hash(PASSWORD, 4), w.userId]);
  const [{ username }] = await w.q<{ username: string }>(`SELECT username FROM users WHERE id = $1`, [w.userId]);
  const agent = request.agent(await rolledBackApp());
  loginSeq += 1;
  const login = await agent
    .post("/api/auth/login")
    .set("X-Forwarded-For", `10.66.${(loginSeq >> 8) & 255}.${loginSeq & 255}`)
    .send({ username, password: PASSWORD });
  if (login.status !== 200) throw new Error(`login failed ${login.status}`);
  const set = await agent.post("/api/auth/set-company").send({ companyId });
  if (set.status !== 200) throw new Error(`set-company failed ${set.status}`);
  return agent;
}

type Row = { id: number; companyId: number; linkedParentCompanyName?: string | null };
const rowsOf = (body: unknown): Row[] =>
  Array.isArray(body) ? body : ((body as { data?: Row[]; items?: Row[] }).data ?? (body as { items: Row[] }).items);

const LISTS = ["/api/containers", "/api/containers?page=1&limit=200", "/api/containers/active"];

describe("linked containers in the destination company's lists", () => {
  it("lists the parent's physical container, named after the parent, in every list family", () =>
    withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const t = await w.trade("A");
      const agent = await signIn(w, w.destinationCompanyId);
      for (const path of LISTS) {
        const res = await agent.get(path);
        expect(res.status, `${path}: ${res.text}`).toBe(200);
        const row = rowsOf(res.body).find((container) => container.id === t.containerId);
        expect(row, path).toBeDefined();
        expect(row?.companyId, path).toBe(w.sourceCompanyId);
        expect(row?.linkedParentCompanyName, path).toBe(w.sourceName);
      }
    }));

  it("hides it again once the trade is cancelled, and never shows it to an unrelated company", () =>
    withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const cancelled = await w.trade("C");
      await cancelled.audit();
      await cancelUnreceivedTrade(
        {
          tradeId: cancelled.tradeId,
          expectedVersion: 1,
          requestKey: `list-cancel-${w.tag}`,
          postingDate: "2026-06-25",
          reason: "Sale called off",
          cancellationEvidence: "Buyer letter",
          sharedChargeDecision: "none",
          confirmGoodsNotReceived: true,
          confirmNoRealCashReversal: true,
        },
        w.identity()
      );
      const active = await w.trade("A");
      const agent = await signIn(w, w.destinationCompanyId);
      for (const path of LISTS) {
        const ids = rowsOf((await agent.get(path)).body).map((container) => container.id);
        expect(ids, path).not.toContain(cancelled.containerId);
        expect(ids, path).toContain(active.containerId);
      }

      const outsider = await w.company("OUT", "erp");
      await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Owner')`, [
        w.userId,
        outsider,
      ]);
      const unrelated = await signIn(w, outsider);
      for (const path of LISTS) {
        const ids = rowsOf((await unrelated.get(path)).body).map((container) => container.id);
        expect(ids, path).not.toContain(active.containerId);
      }
    }));
});
