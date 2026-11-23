/**
 * Company ids that only look like the session company.
 *
 * The company-scope boundary reads a caller-supplied companyId with Number(),
 * while these handlers used to read it with parseInt(): "120e-1" is 12 to the
 * boundary (the session company, so it passes) and 120 to parseInt (another
 * company). Company settings, the GIT agent notes / adjustments / prepaid
 * routes and the transfer WhatsApp group must act only on the session
 * company, answer another company's id like a missing one (404) and write or
 * return nothing for it. The same-company paths keep working.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const AGENT = "Agent Smith";
const enc = encodeURIComponent(AGENT);

/** Company B, whose id is the session company's id times ten, and its alias "<id>e-1". */
async function aliasedCompany(w: FactoryWorld) {
  const id = w.companyId * 10;
  const taken = await w.q(`SELECT 1 FROM companies WHERE id = $1`, [id]);
  if (!taken.length) {
    await w.q(
      `INSERT INTO companies (id, code, name, company_type, base_currency)
       VALUES ($1, $2::varchar, $2::text, 'factory', 'USD')`,
      [id, `${w.tag}B`]
    );
  }
  return { other: id, alias: `${id}e-1` };
}

const ledgerAccount = (w: FactoryWorld, companyId: number, code: string) =>
  w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, active)
     VALUES ($1, $2::varchar, $2::text, 'Liability', 0, true) RETURNING id`,
    [companyId, `${w.tag}${code}`]
  );

const settingsOf = (w: FactoryWorld, companyId: number) =>
  w.q(`SELECT invoice_footer, parent_credit_account_id FROM company_settings WHERE company_id = $1`, [companyId]);

describe("company settings", () => {
  it("refuses an aliased company id with 404 and reads or writes nothing for it", () =>
    withFactoryWorld(async (w) => {
      const { other, alias } = await aliasedCompany(w);
      await w.q(`INSERT INTO company_settings (company_id, invoice_footer) VALUES ($1, 'B footer')`, [other]);
      const post = await w.agent.post("/api/company-settings").send({ companyId: alias, invoiceFooter: "pwned" });
      expect([post.status, post.body.message]).toEqual([404, "Company not found"]);
      const get = await w.agent.get(`/api/company-settings?companyId=${alias}`);
      expect([get.status, get.body.message]).toEqual([404, "Company not found"]);
      expect(get.text).not.toContain("B footer");
      expect(await settingsOf(w, other)).toEqual([{ invoice_footer: "B footer", parent_credit_account_id: null }]);
      expect(await settingsOf(w, w.companyId)).toEqual([]);
    }));

  it("refuses another company's ledger account and saves the session company's", () =>
    withFactoryWorld(async (w) => {
      const { other } = await aliasedCompany(w);
      const foreign = await ledgerAccount(w, other, "BLA");
      const own = await ledgerAccount(w, w.companyId, "ALA");
      for (const field of ["parentCreditAccountId", "spPosPayableAccountId", "spPosProfitAccountId"]) {
        const res = await w.agent.post("/api/company-settings").send({ companyId: w.companyId, [field]: foreign });
        expect([res.status, res.body.message], field).toEqual([404, "Ledger account not found"]);
      }
      expect(await settingsOf(w, w.companyId)).toEqual([]);

      const saved = await w.agent
        .post("/api/company-settings")
        .send({ companyId: w.companyId, parentCreditAccountId: own, invoiceFooter: "A footer" });
      expect(saved.status, saved.text).toBe(200);
      const omitted = await w.agent.post("/api/company-settings").send({ invoiceFooter: "A footer 2" });
      expect(omitted.status, omitted.text).toBe(200);
      expect(await settingsOf(w, w.companyId)).toEqual([
        { invoice_footer: "A footer 2", parent_credit_account_id: own },
      ]);
      const read = await w.agent.get(`/api/company-settings?companyId=${w.companyId}`);
      expect([read.status, read.body.invoiceFooter]).toEqual([200, "A footer 2"]);
    }));
});

describe("git agent routes", () => {
  it("refuses an aliased company id on every route with 404 and writes nothing", () =>
    withFactoryWorld(async (w) => {
      const { other, alias } = await aliasedCompany(w);
      await w.q(`INSERT INTO git_agent_notes (company_id, agent_name, note) VALUES ($1, $2, 'secret')`, [other, AGENT]);
      const adj = await w.one(
        `INSERT INTO git_agent_adjustments (company_id, agent_name, description, amount, type)
         VALUES ($1, $2, 'B fee', 5, 'debit') RETURNING id`,
        [other, AGENT]
      );
      const calls = [
        () => w.agent.get(`/api/git/agent-note/${alias}/${enc}`),
        () => w.agent.put(`/api/git/agent-note/${alias}/${enc}`).send({ note: "x" }),
        () => w.agent.get(`/api/git/agent-notes-bulk/${alias}`),
        () => w.agent.get(`/api/git/agent-adjustments-bulk/${alias}`),
        () => w.agent.get(`/api/git/agent-adjustments/${alias}/${enc}`),
        () =>
          w.agent
            .post(`/api/git/agent-adjustments/${alias}/${enc}`)
            .send({ description: "x", amount: 1, type: "debit" }),
        () => w.agent.delete(`/api/git/agent-adjustments/${alias}/${enc}/${adj}`),
        () => w.agent.get(`/api/git/agent-prepaid/${alias}/${enc}`),
        () => w.agent.post(`/api/git/agent-prepaid/${alias}/${enc}/set-all`).send({ containerIds: [] }),
        () =>
          w.agent.post(`/api/git/agent-prepaid/${alias}/${enc}/replace`).send({ oldContainerId: 1, newContainerId: 2 }),
      ];
      for (const call of calls) {
        const res = await call();
        expect([res.status, res.body.message], `${res.req.method} ${res.req.path}`).toEqual([404, "Company not found"]);
        expect(res.text).not.toContain("secret");
        expect(res.text).not.toContain("B fee");
      }
      const state = await w.q(
        `SELECT (SELECT note FROM git_agent_notes WHERE company_id = $1 AND agent_name = $2) AS note,
                (SELECT count(*) FROM git_agent_adjustments WHERE company_id = $1)::int AS adjustments`,
        [other, AGENT]
      );
      expect(state).toEqual([{ note: "secret", adjustments: 1 }]);

      // The session company's own id still works.
      const own = await w.agent.put(`/api/git/agent-note/${w.companyId}/${enc}`).send({ note: "mine" });
      expect(own.body).toEqual({ ok: true, note: "mine" });
      expect((await w.agent.get(`/api/git/agent-note/${w.companyId}/${enc}`)).body).toEqual({ note: "mine" });
    }));
});

describe("transfer WhatsApp settings", () => {
  it("refuses an aliased company id with 404, lists only accessible companies and saves its own", () =>
    withFactoryWorld(async (w) => {
      const { other, alias } = await aliasedCompany(w);
      await w.q(`UPDATE companies SET transfer_wa_group_chat_id = 'b@g.us', active = true WHERE id = $1`, [other]);
      const res = await w.agent.patch(`/api/git/transfer-wa-settings/${alias}`).send({ groupChatId: "evil@g.us" });
      expect([res.status, res.body.message]).toEqual([404, "Company not found"]);
      const group = (id: number) =>
        w.q<{ g: string | null }>(`SELECT transfer_wa_group_chat_id AS g FROM companies WHERE id = $1`, [id]);
      expect(await group(other)).toEqual([{ g: "b@g.us" }]);

      const listed = await w.agent.get("/api/git/transfer-wa-settings");
      expect(listed.status).toBe(200);
      const ids = (listed.body.companies as { companyId: number }[]).map((c) => c.companyId);
      expect(ids).not.toContain(other);
      expect(listed.text).not.toContain("b@g.us");

      const own = await w.agent.patch(`/api/git/transfer-wa-settings/${w.companyId}`).send({ groupChatId: "a@g.us" });
      expect(own.body).toEqual({ ok: true });
      expect(await group(w.companyId)).toEqual([{ g: "a@g.us" }]);
    }));
});

describe("send stock report", () => {
  it("refuses a non-canonical company id before building any report", () =>
    withFactoryWorld(async (w) => {
      const { alias } = await aliasedCompany(w);
      const res = await w.agent.post("/api/whatsapp/send-stock-report").send({ companyId: alias, recipientId: 1 });
      expect([res.status, res.body.message]).toEqual([400, "Invalid companyId"]);
    }));
});
