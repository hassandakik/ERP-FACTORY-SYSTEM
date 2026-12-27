/**
 * The AI worker end to end: a job is given, the (scripted) model chooses steps,
 * and each change goes through the ERP's real routes on a real port, inside one
 * rolled-back transaction per test. The vendor is a stand-in server.
 */
import type { Server } from "http";
import type { AddressInfo } from "net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startScriptedOpenAi, type ScriptedAnswer, type ScriptedOpenAi } from "./helpers/scriptedOpenAi";
import { rolledBackApp, withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

type Answer = ScriptedAnswer | ((prompt: string) => ScriptedAnswer | Promise<ScriptedAnswer>);
/** What the model answers, in order. */
let answers: Answer[] = [];
let model: ScriptedOpenAi;
let server: Server;
const savedPort = process.env.PORT;

beforeAll(async () => {
  const app = await rolledBackApp();
  server = await new Promise<Server>((resolve) => {
    const listening = app.listen(0, () => resolve(listening));
  });
  process.env.PORT = String((server.address() as AddressInfo).port);
  model = await startScriptedOpenAi((prompt) => {
    const next = answers.shift();
    return typeof next === "function" ? next(prompt) : next;
  });
}, 120_000);

afterAll(async () => {
  if (savedPort === undefined) delete process.env.PORT;
  else process.env.PORT = savedPort;
  await model.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  answers = [];
  model.errors = [];
});

// An expectation that failed while answering is the test's failure, not the vendor's.
afterEach(() => expect(model.errors).toEqual([]));

const TASKS = "/api/ai-agent/tasks";
const step = (tool: string, params: Record<string, unknown> = {}) => ({ say: `Do ${tool}`, tool, params });
const inWorld = (work: (w: FactoryWorld) => Promise<void>) =>
  withFactoryWorld(
    async (w) => {
      await w.q(`UPDATE users SET chatbot_enabled = true WHERE id = $1`, [w.userId]);
      await work(w);
    },
    { companyType: "erp" }
  );

async function giveJob(w: FactoryWorld, script: Answer[], extra: Record<string, unknown> = {}) {
  answers = script;
  const created = await w.agent.post(TASKS).send({ instruction: "Do the job", ...extra });
  expect(created.status, created.text).toBe(201);
  const run = await w.agent.post(`${TASKS}/${created.body.id}/run`).send({});
  expect(run.status, run.text).toBe(200);
  return { id: created.body.id as number, ...(run.body as { status: string; plan: { steps: Step[] } }) };
}
type Step = {
  tool: string;
  name: string;
  status: string;
  error?: string;
  result?: Record<string, unknown>;
  approvalId?: number;
};

const seedItem = (w: FactoryWorld, code: string) =>
  w.one(
    `INSERT INTO stock_items (company_id, code, name, uom, selling_price) VALUES ($1, $2::varchar, $2::text, 'pcs', '10.00') RETURNING id`,
    [w.companyId, code]
  );
const seedSupplier = (w: FactoryWorld, companyId = w.companyId) =>
  w.one(
    `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'ACME Trading', '') RETURNING id`,
    [companyId, `${w.tag}S`]
  );
const approve = (w: FactoryWorld, approvalId?: number) => w.agent.post(`/api/ai-agent/approvals/${approvalId}/approve`);

describe("everyday changes", () => {
  it("creates a category, puts items in it and reports, without asking", async () => {
    await inWorld(async (w) => {
      const itemId = await seedItem(w, `${w.tag}SHOE`);
      const job = await giveJob(w, [
        step("listStockItems", { withoutCategory: true }),
        step("createStockCategory", { name: "Shoes" }),
        async (prompt) => {
          // Already recorded as done while the model decides what comes next.
          const [task] = await w.q<{ plan_json: { steps: Step[] } }>(
            `SELECT plan_json FROM ai_agent_tasks WHERE company_id = $1`,
            [w.companyId]
          );
          expect(task.plan_json.steps.at(-1)?.status).toBe("completed");
          const categoryId = Number(/"id":(\d+),"companyId":\d+,"name":"Shoes"/.exec(prompt)?.[1]);
          return step("setItemsCategory", { itemIds: [itemId], categoryId });
        },
        { reply: "Done. 1 item is now in Shoes." },
      ]);
      expect(job.status).toBe("completed");
      expect(job.plan.steps.map((s) => s.status)).toEqual(["completed", "completed", "completed", "completed"]);
      expect(job.plan.steps.at(-1)).toMatchObject({ tool: "agentReply", name: "Done. 1 item is now in Shoes." });
      const [row] = await w.q(
        `SELECT c.name FROM stock_items i JOIN stock_categories c ON c.id = i.category_id WHERE i.id = $1`,
        [itemId]
      );
      expect(row.name).toBe("Shoes");
      const log = await w.q(`SELECT action_name, status FROM ai_action_log WHERE company_id = $1 ORDER BY id`, [
        w.companyId,
      ]);
      expect(log).toEqual([
        { action_name: "agent_createStockCategory", status: "success" },
        { action_name: "agent_setItemsCategory", status: "success" },
      ]);
    });
  });

  it("creates and updates suppliers and customers with the details the user typed", async () => {
    await inWorld(async (w) => {
      const job = await giveJob(w, [
        step("createSupplier", { legalName: "New Supplier", phone: "+243810000000" }),
        step("createCustomer", { legalName: "New Customer" }),
        { reply: "Both are created." },
      ]);
      expect(job.plan.steps.map((s) => s.error ?? s.status)).toEqual(["completed", "completed", "completed"]);
      const [supplier] = await w.q(
        `SELECT id, phone FROM suppliers WHERE company_id = $1 AND legal_name = 'New Supplier'`,
        [w.companyId]
      );
      expect(supplier.phone).toBe("+243810000000");
      const [customer] = await w.q(`SELECT id FROM customers WHERE company_id = $1 AND legal_name = 'New Customer'`, [
        w.companyId,
      ]);
      const more = await giveJob(w, [
        step("updateSupplier", { supplierId: supplier.id, paymentTerms: "30 days" }),
        step("updateCustomer", { customerId: customer.id, phone: "0970000000" }),
        { reply: "Updated." },
      ]);
      expect(more.plan.steps.map((s) => s.error ?? s.status)).toEqual(["completed", "completed", "completed"]);
    });
  });

  it("tells the model what was refused so it can correct itself, and stops after repeated failures", async () => {
    await inWorld(async (w) => {
      const corrected = await giveJob(w, [
        step("renameStockCategory", { categoryId: 999999999, name: "X" }),
        step("createStockCategory", {}),
        step("noSuchTool"),
        (prompt) => {
          expect(prompt).toContain("Unknown tool: noSuchTool");
          return step("createStockCategory", { name: "X" });
        },
        { reply: "Created X." },
      ]);
      expect(corrected.status).toBe("completed");
      expect(corrected.plan.steps.map((s) => s.status)).toEqual([
        "failed",
        "failed",
        "failed",
        "completed",
        "completed",
      ]);

      const stuck = await giveJob(
        w,
        Array.from({ length: 6 }, () => step("noSuchTool"))
      );
      expect(stuck.status).toBe("failed");
      expect(stuck.plan.steps).toHaveLength(4);
    });
  });

  it("keeps the user's own ERP permissions", async () => {
    await inWorld(async (w) => {
      const otherCompany = await w.one(
        `INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`,
        [`${w.tag}X`]
      );
      const foreign = await seedSupplier(w, otherCompany);
      const job = await giveJob(w, [
        step("listSuppliers", { search: "ACME" }),
        step("searchSuppliers", { query: "ACME" }),
        step("updateSupplier", { supplierId: foreign, legalName: "Taken" }),
        { reply: "I could not." },
      ]);
      expect(job.plan.steps[0].result).toMatchObject({ suppliers: [] });
      expect(job.plan.steps[1].error).toBe("Unknown tool: searchSuppliers");
      expect(job.plan.steps[2].status).toBe("failed");
      const [row] = await w.q(`SELECT legal_name FROM suppliers WHERE id = $1`, [foreign]);
      expect(row.legal_name).toBe("ACME Trading");
      await w.q(`UPDATE users SET chatbot_enabled = false WHERE id = $1`, [w.userId]);
      expect((await w.agent.post(TASKS).send({ instruction: "x" })).status).toBe(403);
      expect((await w.agent.post(`${TASKS}/${job.id}/run`).send({ message: "go on" })).status).toBe(403);
    });
  });
});

describe("changes that wait for approval", () => {
  it("changes a price only after the approval, once, then goes on", async () => {
    await inWorld(async (w) => {
      const itemId = await seedItem(w, `${w.tag}A`);
      const price = async () =>
        (await w.q(`SELECT selling_price FROM stock_items WHERE id = $1`, [itemId]))[0].selling_price;
      const job = await giveJob(w, [step("updatePrices", { prices: [{ code: `${w.tag}A`, newPrice: 25 }] })]);
      expect(job.status).toBe("waiting_for_approval");
      expect(await price()).toBe("10.00");
      const detail = await w.agent.get(`${TASKS}/${job.id}`);
      expect(detail.body.approvals[0].previewJson.prices).toEqual([`${w.tag}A ${w.tag}A: 10.00 → 25.00`]);

      const approvalId = job.plan.steps[0].approvalId;
      const replies = await Promise.all([approve(w, approvalId), approve(w, approvalId)]);
      expect(replies.map((a) => a.status).sort()).toEqual([200, 409]);
      expect(replies.find((a) => a.status === 200)?.body).toMatchObject({ success: true, taskStatus: "planned" });
      expect(await price()).toBe("25.00");

      answers = [{ reply: "The price is 25." }];
      expect((await w.agent.post(`${TASKS}/${job.id}/run`).send({})).body.status).toBe("completed");
    });
  });

  it("changes nothing when rejected, and carries on when the user says what to do instead", async () => {
    await inWorld(async (w) => {
      await seedItem(w, `${w.tag}A`);
      const job = await giveJob(w, [step("updatePrices", { prices: [{ code: `${w.tag}A`, newPrice: 25 }] })]);
      const approvalId = job.plan.steps[0].approvalId;
      expect((await w.agent.post(`/api/ai-agent/approvals/${approvalId}/reject`)).status).toBe(200);
      expect((await approve(w, approvalId)).status).toBe(409);
      answers = [
        (prompt) => {
          expect(prompt).toContain("The user refused this.");
          expect(prompt).toContain("Leave it at 10");
          return { reply: "Left as it is." };
        },
      ];
      const run = await w.agent.post(`${TASKS}/${job.id}/run`).send({ message: "Leave it at 10" });
      expect(run.body.status).toBe("completed");
      expect(run.body.plan.steps.map((s: Step) => s.tool)).toEqual(["updatePrices", "userReply", "agentReply"]);
    });
  });

  it.each(["Journal", "Payment", "Receipt"])("posts a %s and a stock change through the ERP", async (voucherType) => {
    await inWorld(async (w) => {
      const itemId = await seedItem(w, `${w.tag}A`);
      const account = (suffix: string, type: string) =>
        w.one(
          `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, $3, $4) RETURNING id`,
          [w.companyId, `${w.tag}${suffix}`, suffix, type]
        );
      const rent = await account("Rent", "Expense");
      const cash = await account("Cash", "Asset");
      const job = await giveJob(w, [
        step("postVoucher", {
          voucherType,
          description: "Rent",
          debitAccountId: rent,
          creditAccountId: cash,
          amount: "12.5",
        }),
      ]);
      const detail = await w.agent.get(`${TASKS}/${job.id}`);
      expect(detail.body.approvals[0].actionLabel).toBe(
        `Post a ${voucherType.toLowerCase()} of 12.50: debit Rent, credit Cash`
      );
      const posted = await approve(w, job.plan.steps[0].approvalId);
      expect(posted.body).toMatchObject({ success: true, message: null });
      const entries = await w.q(
        `SELECT e.ledger_account_id, e.debit_amount, e.credit_amount FROM voucher_entries e
           JOIN vouchers v ON v.id = e.voucher_id WHERE v.company_id = $1 ORDER BY e.id`,
        [w.companyId]
      );
      expect(entries).toEqual([
        { ledger_account_id: rent, debit_amount: "12.50", credit_amount: "0.00" },
        { ledger_account_id: cash, debit_amount: "0.00", credit_amount: "12.50" },
      ]);

      const stock = await giveJob(w, [
        step("adjustStock", { stockItemId: itemId, locationId: w.locationId, quantity: 5, rate: 2, reason: "Found" }),
      ]);
      expect((await approve(w, stock.plan.steps[0].approvalId)).body).toMatchObject({ success: true, message: null });
      const [inventory] = await w.q(`SELECT quantity FROM inventory WHERE stock_item_id = $1`, [itemId]);
      expect(Number(inventory.quantity)).toBe(5);
    });
  });
});

describe("importing an attached purchase order", () => {
  const attachment = (w: FactoryWorld, itemId: number) => ({
    fileName: "po.xlsx",
    poNumber: `${w.tag}PO`,
    containerNumber: `${w.tag}CONT`,
    importDate: "2026-12-01",
    currency: "USD",
    supplierId: null,
    supplierRaw: "ACME",
    lines: [
      { rawName: "Known", stockItemId: itemId, qty: "10", rate: "2.50" },
      { rawName: "Mystery", stockItemId: null, qty: "4", rate: "5" },
    ],
    charges: { freight: 7, discount: 2 },
  });

  it("asks for the lines it could not match, then imports exactly what the file says", async () => {
    await inWorld(async (w) => {
      const known = await seedItem(w, `${w.tag}K`);
      const other = await seedItem(w, `${w.tag}M`);
      const supplierId = await seedSupplier(w);
      const job = await giveJob(
        w,
        [
          (prompt) => {
            expect(prompt).toContain('"linesWithoutStockItem":[{"line":2,"name":"Mystery"}]');
            return step("importPurchaseOrder", { supplierId });
          },
          step("importPurchaseOrder", { supplierId, matches: [{ line: 2, stockItemId: other }] }),
        ],
        { attachment: attachment(w, known) }
      );
      expect(job.plan.steps[0].error).toContain("2: Mystery");
      expect(job.status).toBe("waiting_for_approval");
      expect(JSON.stringify(job.plan)).not.toContain('Mystery","stockItemId');
      const detail = await w.agent.get(`${TASKS}/${job.id}`);
      expect(detail.body.approvals[0].actionLabel).toBe(
        `Import PO ${w.tag}PO from ACME Trading. Lines: 2, total USD 50.00`
      );
      const posted = await approve(w, job.plan.steps[1].approvalId);
      expect(posted.body).toMatchObject({ success: true, message: null });
      const lines = await w.q(
        `SELECT l.stock_item_id, l.quantity, l.rate FROM po_line_items l JOIN purchase_orders p ON p.id = l.po_id
          WHERE p.company_id = $1 AND p.po_number = $2 ORDER BY l.id`,
        [w.companyId, `${w.tag}PO`]
      );
      expect(lines).toEqual([
        { stock_item_id: known, quantity: "10.000", rate: "2.50" },
        { stock_item_id: other, quantity: "4.000", rate: "5.00" },
      ]);

      // The same order again is refused by the ERP, and the job says so.
      const again = await giveJob(
        w,
        [step("importPurchaseOrder", { supplierId, matches: [{ line: 2, stockItemId: other }] })],
        { attachment: attachment(w, known) }
      );
      const refused = await approve(w, again.plan.steps[0].approvalId);
      expect(refused.body).toMatchObject({ success: false, taskStatus: "planned" });
      expect(refused.body.message).toContain("already exists");
    });
  });
});

describe("who sees what", () => {
  it("shows no purchase costs to a user who may not see them, and does not let them approve", async () => {
    await inWorld(async (w) => {
      const itemId = await seedItem(w, `${w.tag}A`);
      const adjust = step("adjustStock", {
        stockItemId: itemId,
        locationId: w.locationId,
        quantity: 5,
        rate: 77.5,
        reason: "Found",
      });
      const job = await giveJob(w, [adjust]);
      await w.q(`UPDATE users SET hidden_erp_cost_fields = ARRAY['sales_profit_cost'] WHERE id = $1`, [w.userId]);
      const detail = await w.agent.get(`${TASKS}/${job.id}`);
      expect(detail.body.approvals).toHaveLength(1);
      expect(detail.text).not.toContain("77.5");
      expect((await w.agent.get(TASKS)).text).not.toContain("77.5");
      const refused = await approve(w, job.plan.steps[0].approvalId);
      expect(refused.status).toBe(403);
      expect(refused.body.code).toBe("AI_WORKER_COSTS_HIDDEN");
      const own = await giveJob(w, [adjust, { reply: "I cannot." }]);
      expect(own.plan.steps[0]).toMatchObject({ status: "failed" });
    });
  });

  it("asks in the user's language", async () => {
    await inWorld(async (w) => {
      const categoryId = await w.one(
        `INSERT INTO stock_categories (company_id, name) VALUES ($1, 'Bags') RETURNING id`,
        [w.companyId]
      );
      await w.q(`INSERT INTO user_language_preferences (user_id, preferred_language) VALUES ($1, 'fr')`, [w.userId]);
      const job = await giveJob(w, [step("removeStockCategory", { categoryId })]);
      const detail = await w.agent.get(`${TASKS}/${job.id}`);
      expect(detail.body.approvals[0].actionLabel).toBe("Désactiver la catégorie Bags");
      expect((await approve(w, job.plan.steps[0].approvalId)).body).toMatchObject({ success: true });
      const [row] = await w.q(`SELECT active FROM stock_categories WHERE id = $1`, [categoryId]);
      expect(row.active).toBe(false);
    });
  });

  it("asks before moving more than 50 items", async () => {
    await inWorld(async (w) => {
      const itemIds: number[] = [];
      for (let n = 0; n < 51; n++) itemIds.push(await seedItem(w, `${w.tag}I${n}`));
      const categoryId = await w.one(
        `INSERT INTO stock_categories (company_id, name) VALUES ($1, 'Bags') RETURNING id`,
        [w.companyId]
      );
      const job = await giveJob(w, [step("setItemsCategory", { itemIds, categoryId })]);
      expect(job.status).toBe("waiting_for_approval");
      const detail = await w.agent.get(`${TASKS}/${job.id}`);
      expect(detail.body.approvals[0].actionLabel).toBe("Put items in category Bags. Items: 51");
      expect(detail.body.approvals[0].previewJson.items).toHaveLength(51);
    });
  });
});

describe("stopping", () => {
  it("does nothing more once the user cancels", async () => {
    await inWorld(async (w) => {
      const created = await w.agent.post(TASKS).send({ instruction: "x" });
      answers = [
        async () => {
          await w.agent.delete(`${TASKS}/${created.body.id}`);
          return step("createStockCategory", { name: "Too late" });
        },
      ];
      const run = await w.agent.post(`${TASKS}/${created.body.id}/run`).send({});
      expect(run.body.status).toBe("cancelled");
      expect(await w.q(`SELECT id FROM stock_categories WHERE company_id = $1`, [w.companyId])).toEqual([]);
    });
  });

  it("is not run twice at once, and a run that was cut off is not repeated blindly", async () => {
    await inWorld(async (w) => {
      const created = await w.agent.post(TASKS).send({ instruction: "x" });
      const url = `${TASKS}/${created.body.id}/run`;
      const running = { steps: [{ id: "1", name: "Create", tool: "createSupplier", params: {}, status: "running" }] };
      await w.q(`UPDATE ai_agent_tasks SET status = 'running', plan_json = $2::jsonb, updated_at = $3 WHERE id = $1`, [
        created.body.id,
        JSON.stringify(running),
        new Date(),
      ]);
      expect((await w.agent.post(url).send({})).status).toBe(409);
      await w.q(`UPDATE ai_agent_tasks SET updated_at = updated_at - interval '10 minutes' WHERE id = $1`, [
        created.body.id,
      ]);
      answers = [{ reply: "Please check." }];
      const run = await w.agent.post(url).send({});
      expect(run.body.plan.steps[0]).toMatchObject({ status: "failed" });
      expect(run.body.plan.steps[0].error).toContain("cut off");
    });
  });

  it("says when no AI service answers or none is set up", async () => {
    await inWorld(async (w) => {
      const job = await giveJob(w, []);
      expect(job.status).toBe("failed");
      const detail = await w.agent.get(`${TASKS}/${job.id}`);
      expect(detail.body.errorMessage).toContain("did not answer");
      vi.stubEnv("OPENAI_API_KEY", "");
      const refused = await w.agent.post(TASKS).send({ instruction: "x" });
      vi.unstubAllEnvs();
      expect(refused.status).toBe(409);
    });
  });
});
