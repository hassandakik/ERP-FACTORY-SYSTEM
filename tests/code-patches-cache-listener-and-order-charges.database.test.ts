/** The code assistant's file patches, the cache listener shared by server instances, journals that settle an order charge, and settlement ids. */
import fs from "node:fs";
import path from "node:path";
import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { db, pool } from "../server/db";
import { startReadMicrocacheCoordinator } from "../server/services/performance/readMicrocacheCoordinator";
import {
  createReadMicrocacheAuthGate,
  handleReadMicrocacheWrite,
} from "../server/routes/performance/readMicrocacheGates";
import {
  journalBaseTotal,
  journalRate,
  journalTotals,
  syncJournalToOrderCharge,
} from "../server/services/vouchers/syncJournalToOrderCharge";
import {
  isSameManualCashLifecycle,
  parseSettlementSourceId,
  postingRevisionRank,
} from "../server/services/vouchers/loadGoldenCoastSettlementForDelete";

afterEach(() => vi.unstubAllEnvs());

describe("the code assistant", () => {
  it("is off unless the server turns it on, and never leaves the project or overwrites a changed file", () =>
    withFactoryWorld(async (w) => {
      const apply = (body: object, who = w.agent) => who.post("/api/chatbot/apply-patch").send(body);
      vi.stubEnv("CODE_AGENT_ENABLED", "false");
      expect((await apply({ filePath: "a.txt", newContent: "x" })).body.code).toBe("CODE_AGENT_DISABLED");
      vi.stubEnv("CODE_AGENT_ENABLED", "true");
      vi.stubEnv("GITHUB_REPO_URL", "");
      vi.stubEnv("GITHUB_TOKEN", "");
      const folder = fs.mkdtempSync(path.join(process.cwd(), "tests", ".patch-"));
      const filePath = path.relative(process.cwd(), path.join(folder, "deep", "note.txt"));
      const read = () => fs.readFileSync(path.join(process.cwd(), filePath), "utf8");
      try {
        expect((await apply({})).body.message).toBe("filePath and newContent are required");
        expect((await apply({ filePath: "../../outside.txt", newContent: "x" })).body.message).toContain(
          "Path traversal rejected"
        );
        expect((await apply({ filePath: ".env", newContent: "x" })).body.message).toContain("Sensitive file rejected");
        const clerk = await w.agentFor("Manager");
        expect((await apply({ filePath, newContent: "one" }, clerk)).status).toBe(403);
        expect(fs.existsSync(path.join(process.cwd(), filePath))).toBe(false);
        const made = await apply({ filePath, newContent: "one", description: "Start" });
        expect(made.status, made.text).toBe(200);
        expect(read()).toBe("one");
        expect((await apply({ filePath, newContent: "two" })).status).toBe(409);
        expect((await apply({ filePath, newContent: "two", originalContent: "other" })).status).toBe(409);
        expect(read()).toBe("one");
        expect((await apply({ filePath, newContent: "two", originalContent: "one" })).status).toBe(200);
        expect(read()).toBe("two");
        const rows = await w.q<{ id: number; description: string | null }>(
          `SELECT id, description FROM code_patch_history WHERE company_id = $1 ORDER BY id`,
          [w.companyId]
        );
        expect(rows.map((row) => row.description)).toEqual(["Start", null]);
        const revert = (id: number) => w.agent.post(`/api/chatbot/revert-patch/${id}`).send({});
        expect((await revert(999999999)).status).toBe(404);
        expect((await revert(rows[1].id)).status).toBe(200);
        expect(read()).toBe("one");
        expect((await revert(rows[1].id)).body.message).toBe("Patch has already been reverted");
      } finally {
        fs.rmSync(folder, { recursive: true, force: true });
      }
      const push = (body: object) => w.agent.post("/api/chatbot/git-push").send(body);
      expect((await push({ files: [] })).body.message).toBe("files array is required");
      expect((await push({ files: ["a.txt"], message: " " })).body.message).toBe("Commit message is required");
      expect((await push({ files: ["../a.txt"], message: "Go" })).body.message).toContain("Path traversal rejected");
      await w.q(`DELETE FROM system_settings WHERE key IN ('github_repo_url', 'github_token')`);
      expect((await push({ files: ["package.json"], message: "Go" })).body.error).toContain(
        "repository URL is not configured"
      );
      await w.q(`INSERT INTO system_settings (key, value) VALUES ('github_token', 'U2FsdGVkX1old')`);
      expect((await push({ files: ["package.json"], message: "Go" })).body).toEqual({
        success: false,
        error: "TOKEN_RESET",
      });
      await w.q(`DELETE FROM system_settings WHERE key = 'github_token'`);
      const save = (body: object) => w.agent.patch("/api/chatbot/github-settings").send(body);
      expect((await save({})).body.message).toBe("repoUrl or token is required");
      expect(
        (await save({ repoUrl: "https://someone:secret@example.test/team/app.git", token: "tok-123456" })).status
      ).toBe(200);
      expect((await save({ repoUrl: "https://example.test/team/app2.git" })).status).toBe(200);
      const saved = await w.q<{ key: string; value: string }>(
        `SELECT key, value FROM system_settings WHERE key IN ('github_repo_url', 'github_token') ORDER BY key`
      );
      expect(saved[0].value).toBe("https://example.test/team/app2.git");
      expect(saved[1].value).toMatch(/^v2:/);
      const shown = await w.agent.get("/api/chatbot/github-settings");
      expect(shown.status).toBe(200);
      expect(shown.text).not.toContain("tok-123456");
    }));
});

describe("the cache listener", () => {
  const channel = "erp_read_microcache_invalidate";
  const until = (check: () => void) => vi.waitFor(check, { timeout: 5000, interval: 20 });

  it("hears other instances but not itself, and goes back to uncached reads when its connection drops", async () => {
    const heard: unknown[] = [];
    const listener = startReadMicrocacheCoordinator((invalidation) => heard.push(invalidation ?? "all"));
    try {
      await until(() => expect(listener.isReady()).toBe(true));
      const say = (payload: unknown) =>
        pool.query("SELECT pg_notify($1, $2)", [
          channel,
          typeof payload === "string" ? payload : JSON.stringify(payload),
        ]);
      const from = (invalidation?: unknown) => say({ version: 1, sourceInstanceId: "another", invalidation });
      await listener.publishInvalidation({ companyIds: [1] });
      await from({ companyIds: [7, "8", 0, "x"], topics: ["nonsense"], locationIds: [] });
      await until(() => expect(heard).toEqual([{ companyIds: [7, 8] }]));
      await from({ companyIds: "7", locationIds: [3] });
      await from();
      await say("old-instance");
      await say({ version: 2, sourceInstanceId: "another" });
      await say("{broken");
      await until(() => expect(heard.slice(1)).toEqual([{ locationIds: [3] }, "all", "all", "all", "all"]));
      await pool.query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE query = 'LISTEN ${channel}' AND datname = current_database()`
      );
      await until(() => expect(listener.isReady()).toBe(false));
      expect(heard).toHaveLength(7);
    } finally {
      await listener.stop();
    }
    expect(listener.isReady()).toBe(false);
  });

  it("stands behind the login and the till's own location, and clears once per finished write", () =>
    withFactoryWorld(async (w) => {
      const session: Record<string, unknown> = {};
      const cleared: unknown[] = [];
      const app = express();
      app.use((req, _res, next) => {
        Object.assign(req, { session });
        next();
      });
      app.use(createReadMicrocacheAuthGate({ middleware: (_req, res) => void res.json({ served: true }) }));
      const path = `/api/locations/${w.locationId}/inventory`;
      expect((await request(app).post(path)).body).toEqual({ served: true });
      expect((await request(app).get(path)).status).toBe(401);
      Object.assign(session, { userId: w.userId, currentCompanyId: w.companyId, currentRole: "Admin", role: "Admin" });
      expect((await request(app).get(path)).body).toEqual({ served: true });

      const writes = express();
      writes.use((req, _res, next) => {
        Object.assign(req, { session });
        next();
      });
      writes.use((req, res, next) =>
        handleReadMicrocacheWrite(req, res, next, req.method, (invalidation) => cleared.push(invalidation))
      );
      writes.post("/api/vouchers", (_req, res) => void res.json({ ok: true }));
      writes.post("/api/stock-items", (_req, res) => void res.status(400).json({ ok: false }));
      await request(writes).post("/api/stock-items");
      expect(cleared).toEqual([]);
      await request(writes).post("/api/vouchers");
      expect(cleared).toHaveLength(1);
    }));
});

describe("a journal that settles an order charge", () => {
  it("updates the one unlinked charge, then the linked one, with the order total and the customer's balance", () =>
    withFactoryWorld(async (w) => {
      const customer = await w.one(
        `INSERT INTO customers (company_id, legal_name, code) VALUES ($1, 'Rosa', $2) RETURNING id`,
        [w.companyId, `${w.tag}R`]
      );
      const account = (code: string) =>
        w.one(
          `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2::text, $2::text, 'Expense') RETURNING id`,
          [w.companyId, `${w.tag}${code}`]
        );
      const [freight, twice] = [await account("FRT"), await account("TWO")];
      const order = await w.one(
        `INSERT INTO customer_orders (company_id, customer_id, order_date, status, location_id) VALUES ($1, $2, '2026-05-04', 'LOADING', $3) RETURNING id`,
        [w.companyId, customer, w.locationId]
      );
      const charge = (ledger: number, amount: number) =>
        w.one(
          `INSERT INTO customer_order_charges (order_id, name, amount, ledger_account_id) VALUES ($1, 'Freight', $2, $3) RETURNING id`,
          [order, amount, ledger]
        );
      const linked = await charge(freight, 20);
      await charge(twice, 1);
      await charge(twice, 2);
      await w.q(
        `INSERT INTO customer_balances (company_id, customer_id, transaction_date, transaction_type, reference_id, reference_type, debit_amount, balance)
         VALUES ($1, $2, '2026-05-04', 'INVOICE', $3, 'INVOICE', 23, 23)`,
        [w.companyId, customer, order]
      );
      const voucher = await w.one(
        `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount) VALUES ($1, $2, 'Journal', '2026-05-04', 1) RETURNING id`,
        [w.companyId, `J${w.tag}`]
      );
      const line = (
        customerId: number | null,
        ledgerAccountId: number | null,
        debitAmount: string,
        creditAmount: string
      ) => ({
        customerId,
        ledgerAccountId,
        debitAmount,
        creditAmount,
      });
      const sync = (ledger: number, amount: string) =>
        db.transaction((tx) =>
          syncJournalToOrderCharge(
            tx,
            w.companyId,
            [line(customer, null, amount, "0"), line(null, ledger, "0", amount)],
            voucher
          )
        );
      const state = async () => {
        const charges = await w.q<{ amount: number; voucher: number | null }>(
          `SELECT amount::float AS amount, voucher_id AS voucher FROM customer_order_charges WHERE order_id = $1 ORDER BY id`,
          [order]
        );
        const [total] = await w.q<{ total: number; owed: number }>(
          `SELECT o.grand_total::float AS total, b.balance::float AS owed FROM customer_orders o JOIN customer_balances b ON b.reference_id = o.id AND b.company_id = o.company_id WHERE o.id = $1`,
          [order]
        );
        return [charges.map((row) => row.amount), charges[0].voucher, total.total, total.owed];
      };
      await sync(twice, "50");
      expect((await state())[0]).toEqual([20, 1, 2]);
      await sync(freight, "35.50");
      expect(await state()).toEqual([[35.5, 1, 2], voucher, 38.5, 38.5]);
      await sync(freight, "30");
      expect(await state()).toEqual([[30, 1, 2], voucher, 33, 33]);
      expect(linked).toBeGreaterThan(0);
    }));

  it("adds the two sides exactly and turns them into dollars at the voucher's rate", () => {
    const totals = journalTotals([
      { type: "DR", amount: "0.1" },
      { type: "DR", amount: 0.2 },
      { type: "CR", amount: "" },
      { type: "CR", amount: "5" },
      {},
    ]);
    expect([totals.debits.toString(), totals.credits.toString()]).toEqual(["0.3", "5"]);
    expect(journalRate("USD", "600").toString()).toBe("1");
    expect(journalRate("CFA", "abc").isNaN()).toBe(true);
    expect(journalBaseTotal("CFA", totals, journalRate("CFA", "2")).toString()).toBe("2.5");
    expect(journalBaseTotal("USD", totals, journalRate("USD", null)).toString()).toBe("5");
  });
});

describe("a till settlement's source id", () => {
  it("names the sale, the step and the revision, and pairs a posting with its own reversal", () => {
    const read = (id: string) => {
      const parsed = parseSettlementSourceId(id);
      if (!parsed) throw new Error(`unreadable ${id}`);
      return parsed;
    };
    for (const id of [
      "a:b:c",
      "s:d:create:other",
      "s:d:later:hadi_cash_receipt",
      ":d:reversal:1:hadi_cash_receipt",
      "s:d:reversal:0:hadi_cash_receipt",
    ])
      expect(parseSettlementSourceId(id), id).toBeNull();
    const first = read("shop:1:d1:create:hadi_cash_receipt");
    expect(first).toMatchObject({ clientSaleId: "shop:1", digest: "d1", phase: "posting", revision: "create" });
    const edited = read("shop:1:d2:edit1:gc_cash_transfer");
    const undone = read("shop:1:d1:reversal:1:gc_cash_transfer");
    expect(undone).toMatchObject({ clientSaleId: "shop:1", phase: "reversal", reversalRevision: 1 });
    expect(["create", "edit3", "edit0", "x"].map(postingRevisionRank)).toEqual([0, 3, null, null]);
    expect(isSameManualCashLifecycle(undone, first)).toBe(true);
    expect(isSameManualCashLifecycle(undone, edited)).toBe(false);
    expect(isSameManualCashLifecycle(first, undone)).toBe(true);
    expect(isSameManualCashLifecycle(edited, undone)).toBe(false);
    expect(isSameManualCashLifecycle(undone, undone)).toBe(true);
    expect(isSameManualCashLifecycle(first, first)).toBe(true);
    expect(isSameManualCashLifecycle(read("other:d1:create:gc_cash_transfer"), first)).toBe(false);
    expect(isSameManualCashLifecycle(first, read("shop:1:d1:create:payable_reclass"))).toBe(false);
  });
});
