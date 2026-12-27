/**
 * AI Command Center data tools and plans follow the chat assistant's access
 * and vendor rules (audit SEC-05, 2.18): access comes from resolveChatAccess,
 * a POS user gets no company data, a user without cost visibility gets no
 * cost, profit, margin or pricing-health figures, and the plan request reaches
 * the vendor only through the shared caller that applies buildVendorPayload.
 */
import type { Request } from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { pool } from "../server/db";
import { NO_AGENT_DATA_ACCESS, runTool } from "../server/aiAgentTools";
import { resolveChatAccess, type ChatAccess } from "../server/chat/chatAccess";
import type { VendorPayload } from "../server/chat/chatRedaction";
import { startScriptedOpenAi, type ScriptedOpenAi } from "./helpers/scriptedOpenAi";
import { askNextStep } from "../server/services/aiAgent/agentNextStep";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { createRoleUser, signInAdmin, signInAs, type Agent } from "./helpers/routeCoverageSession";

const PREFIX = "aiagentscope";
let model: ScriptedOpenAi;
const COST_KEYS = /avgCost|totalValue|pricingStatus|pricingIssues|"cost"|profit|margin|priceGap|potentialLoss/i;
let ctx: TestContext;

async function accessFor(role: string, deny: string[] = []): Promise<ChatAccess> {
  const { userId } = await createRoleUser(ctx, PREFIX, role, deny);
  const path = "/api/ai-agent/tasks";
  return resolveChatAccess({
    session: { userId, currentCompanyId: ctx.companyId },
    originalUrl: path,
    path,
  } as Request);
}

async function runOverviewTask(agent: Agent) {
  const created = await agent.post("/api/ai-agent/tasks").send({ instruction: "How is the business doing?" });
  expect(created.status).toBe(201);
  const run = await agent.post(`/api/ai-agent/tasks/${created.body.id}/run`).send({});
  expect(run.status).toBe(200);
  return { id: created.body.id as number, result: run.body.plan.steps[0].result as Record<string, unknown> };
}

beforeAll(async () => {
  // The model asks for the business overview, then finishes.
  model = await startScriptedOpenAi((prompt) =>
    prompt.includes("Result of getBusinessAlerts")
      ? { reply: "Here it is." }
      : { say: "Look", tool: "getBusinessAlerts", params: {} }
  );
  ctx = await seedTestData(PREFIX);
  // Selling below the 10.00 average cost puts every fixture item in pricing health.
  await pool.query("UPDATE stock_items SET selling_price='5.00' WHERE company_id=$1", [ctx.companyId]);
}, 60000);

afterAll(async () => {
  await model.close();
  await pool.query("DELETE FROM ai_agent_approvals WHERE company_id=$1", [ctx.companyId]);
  await pool.query("DELETE FROM ai_agent_tasks WHERE company_id=$1", [ctx.companyId]);
  await cleanupTestData(PREFIX);
  closeTestServer();
}, 60000);

describe("AI Command Center data tools", () => {
  it("give a POS user no company data", async () => {
    const pos = await accessFor("POS");
    for (const tool of ["searchStockItems", "getBusinessAlerts", "searchCustomers", "validateItemCodes"]) {
      expect(await runTool(ctx.companyId, "u", tool, { query: PREFIX }, pos)).toEqual({
        ok: false,
        error: NO_AGENT_DATA_ACCESS,
      });
    }
  });

  it("leave cost figures out for a user without cost visibility", async () => {
    const full = await accessFor("Manager");
    const noCosts = await accessFor("Manager", ["fld_cost_price"]);
    const params = { query: `${PREFIX}-ITEM` };

    const fullItems = await runTool(ctx.companyId, "u", "searchStockItems", params, full);
    expect(fullItems.data).toMatchObject({
      count: 3,
      items: expect.arrayContaining([expect.objectContaining({ avgCost: "10.00" })]),
    });
    const items = await runTool(ctx.companyId, "u", "searchStockItems", params, noCosts);
    expect(items.data).toMatchObject({ count: 3 });
    expect((items.data as { items: unknown[] }).items[0]).toMatchObject({ sellingPrice: "5.00", totalQty: "100.000" });
    expect(JSON.stringify(items.data)).not.toMatch(COST_KEYS);

    const fullAlerts = await runTool(ctx.companyId, "u", "getBusinessAlerts", {}, full);
    expect((fullAlerts.data as { pricingIssues: unknown[] }).pricingIssues).toHaveLength(3);
    const alerts = await runTool(ctx.companyId, "u", "getBusinessAlerts", {}, noCosts);
    expect(alerts.ok).toBe(true);
    expect(alerts.data).toHaveProperty("today.revenue");
    expect(JSON.stringify(alerts.data)).not.toMatch(COST_KEYS);
  });

  it("apply the same rules over HTTP, including to a stored task another user ran", async () => {
    const admin = await signInAdmin(ctx, PREFIX);
    await pool.query("UPDATE users SET chatbot_enabled=true WHERE username LIKE $1", [`${PREFIX}%`]);
    const adminTask = await runOverviewTask(admin);
    expect(JSON.stringify(adminTask.result)).toMatch(/pricingIssues|profit/);

    const { username } = await createRoleUser(ctx, PREFIX, "Manager", ["fld_cost_price"]);
    await pool.query("UPDATE users SET chatbot_enabled=true WHERE username=$1", [username]);
    const manager = await signInAs(ctx, username);
    const managerTask = await runOverviewTask(manager);
    expect(managerTask.result).toHaveProperty("lowStock");
    expect(JSON.stringify(managerTask.result)).not.toMatch(COST_KEYS);

    const detail = await manager.get(`/api/ai-agent/tasks/${adminTask.id}`);
    expect(detail.status).toBe(200);
    expect(JSON.stringify(detail.body.planJson)).not.toMatch(COST_KEYS);
    const list = await manager.get("/api/ai-agent/tasks");
    expect(JSON.stringify(list.body)).not.toMatch(COST_KEYS);
    expect(JSON.stringify((await admin.get(`/api/ai-agent/tasks/${adminTask.id}`)).body.planJson)).toMatch(/profit/);
  });
});

describe("the AI worker's requests to the vendor", () => {
  it("go out only as a redacted payload, and its JSON answer is the next step", async () => {
    const sent: Array<{ provider: string; payload: VendorPayload }> = [];
    const plan = {
      taskType: "general",
      description: "",
      steps: [
        {
          id: "step_1",
          name: "Look",
          tool: "searchSuppliers",
          params: {},
          requiresApproval: false,
          status: "completed" as const,
          result: { email: "private@supplier.example" },
        },
      ],
    };
    const next = await askNextStep("Create supplier A, ops@factory.example, api_key=live-123456", plan, {
      available: ["chatgpt"],
      call: async (provider, payload) => {
        sent.push({ provider, payload });
        return '```json\n{"say":"Create it","tool":"createSupplier","params":{"legalName":"A"}}\n```';
      },
    });
    expect(sent).toHaveLength(1);
    expect(sent[0].payload.userMessage).toContain("api_key=[redacted]");
    // What the user typed is needed to save it; what the ERP answered is masked.
    expect(sent[0].payload.userMessage).toContain("ops@factory.example");
    expect(JSON.stringify(sent[0].payload.conversationHistory)).not.toContain("private@supplier.example");
    expect(next).toEqual({ say: "Create it", tool: "createSupplier", params: { legalName: "A" } });
  });

  it("answers null for a reply that is not a step, and throws when no vendor answers", async () => {
    const plan = { taskType: "general", description: "", steps: [] };
    const answer = (text: string) => ({ available: ["gemini" as const], call: async () => text });
    expect(await askNextStep("x", plan, answer("Sure, I will do that!"))).toBeNull();
    expect(await askNextStep("x", plan, answer('{"tool": 5}'))).toBeNull();
    const down = async () => {
      throw new Error("down");
    };
    await expect(askNextStep("x", plan, { available: ["gemini"], call: down })).rejects.toThrow("down");
  });
});
