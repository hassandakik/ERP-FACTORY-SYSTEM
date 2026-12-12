/**
 * The chat assistant reads only what the user may see through the ERP routes
 * (audit SEC-05). Access is resolved from canonical role and permission rows,
 * and the data tools apply it: a POS user gets no company data, a user without
 * cost visibility gets reports and tool prompts without cost figures.
 */
import type { Request } from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { pool } from "../server/db";
import {
  applyChatAccessToResult,
  effectiveChatIntent,
  resolveChatAccess,
  type ChatAccess,
} from "../server/chat/chatAccess";
import { buildToolSystemPrompt } from "../server/chat/prompts";
import { runDataQuery } from "../server/chat/reports";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { createRoleUser } from "./helpers/routeCoverageSession";

const PREFIX = "chatscope";
let ctx: TestContext;

function chatRequest(userId: string): Request {
  const path = "/api/chatbot/message";
  return { session: { userId, currentCompanyId: ctx.companyId }, originalUrl: path, path } as unknown as Request;
}

async function accessFor(role: string, deny: string[] = [], hidden: string[] = []): Promise<ChatAccess> {
  const { userId } = await createRoleUser(ctx, PREFIX, role, deny);
  if (hidden.length) await pool.query("UPDATE users SET hidden_erp_cost_fields=$2 WHERE id=$1", [userId, hidden]);
  return resolveChatAccess(chatRequest(userId));
}

async function report(queryType: string) {
  return runDataQuery({
    companyId: ctx.companyId,
    params: { queryType },
    dateFrom: "2026-01-01",
    dateTo: "2026-12-31",
    todayStr: "2026-12-09",
    todayDate: new Date("2026-12-09T00:00:00Z"),
    thisMonthStart: "2026-12-01",
    lastMonthStart: "2026-11-01",
    lastMonthEnd: "2026-11-30",
    rowLimit: 10,
    userMessage: queryType,
    fmt: (n) => String(n),
    fmtDec: (n) => String(n),
  });
}

beforeAll(async () => {
  ctx = await seedTestData(PREFIX);
});

afterAll(async () => {
  await cleanupTestData(PREFIX);
  closeTestServer();
});

describe("chat access", () => {
  it("follows the role and cost-visibility rules the routes use", async () => {
    expect(await accessFor("POS")).toMatchObject({ erpData: false, showCosts: false, codeAgent: false });
    expect(await accessFor("Manager")).toMatchObject({ erpData: true, showCosts: true, codeAgent: false });
    expect(await accessFor("Manager", ["fld_cost_price"])).toMatchObject({ erpData: true, showCosts: false });
    expect(await accessFor("Owner", [], ["sales_profit_cost"])).toMatchObject({ erpData: true, showCosts: false });
    expect(await accessFor("Developer")).toMatchObject({ erpData: true, showCosts: true, codeAgent: true });
    expect(await resolveChatAccess(chatRequest("no-such-user"))).toMatchObject({ erpData: false, showCosts: false });
  });

  it("answers a POS user without company data and keeps code intents to Developers", async () => {
    const pos = await accessFor("POS");
    const manager = await accessFor("Manager");
    const developer = await accessFor("Developer");
    for (const intent of ["inventory_query", "business_summary", "create_voucher", "general"]) {
      expect(effectiveChatIntent(intent, pos, true)).toBe("general_knowledge");
      expect(effectiveChatIntent(intent, manager, true)).toBe(intent);
    }
    expect(effectiveChatIntent("code_read", manager, true)).toBe("general_knowledge");
    expect(effectiveChatIntent("code_read", developer, false)).toBe("general_knowledge");
    expect(effectiveChatIntent("code_edit", developer, true)).toBe("code_edit");
  });

  it("returns reports without cost, profit or margin to a user without cost visibility", async () => {
    const noCosts = await accessFor("Manager", ["fld_cost_price"]);
    const full = await accessFor("Admin");
    const pl = await report("pl_summary");
    const topSelling = await report("top_selling_items");
    const labels = (value: unknown) => JSON.stringify(value);

    expect(labels(pl)).toMatch(/Cost of Goods Sold/);
    expect(labels(topSelling)).toMatch(/"Profit"/);
    const redacted = applyChatAccessToResult({ dataQueryResult: { reports: [pl, topSelling] } }, noCosts);
    const [plShown, topShown] = (redacted.dataQueryResult as { reports: Array<Record<string, unknown>> }).reports;
    // Titles name the report; every figure label and column is checked.
    expect(labels([plShown.stats, topShown.table])).not.toMatch(/cost|profit|margin/i);
    expect(labels(plShown.stats)).toMatch(/Revenue/);
    expect((topShown.table as { headers: string[] }).headers).toEqual([
      "#",
      "Item",
      "Code",
      "Qty Sold",
      "Revenue",
      "Transactions",
    ]);
    expect(applyChatAccessToResult({ dataQueryResult: pl }, full).dataQueryResult).toEqual(pl);
  });

  it("leaves cost figures out of the tool prompt for a user without cost visibility", () => {
    const data = {
      items: [
        {
          name: "Cream dress",
          code: "CD1",
          totalQty: 4,
          sellingPrice: "25.00",
          avgCost: "987.65",
          totalValue: "3950.60",
          pricingStatus: "PROFITABLE",
        },
      ],
      lowStock: [],
      locationBreakdown: [{ location: "Main", quantity: 4, avgCost: "987.65", totalValue: "3950.60" }],
    };
    const full = buildToolSystemPrompt("inventory_query", data as never);
    const restricted = buildToolSystemPrompt("inventory_query", data as never, undefined, false);
    expect(full).toContain("987.65");
    expect(restricted).toContain("Cream dress (CD1): qty=4, sellingPrice=25.00");
    expect(restricted).not.toMatch(/987\.65|3950\.60|avgCost|value=/);
  });
});
