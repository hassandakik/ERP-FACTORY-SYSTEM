/**
 * The AI chat "confirm stock transfer" action forwards to POST
 * /api/stock-transfers on this server with the user's session cookie. With CSRF
 * enforcement on (the production default) that forwarded request must carry
 * the session's CSRF token, or the CSRF guard refuses it with 403 and the
 * confirmed transfer never happens.
 *
 * Unlike tests/chatbot-confirm-stock-transfer-coverage.test.ts, nothing is
 * stubbed here: the app listens on a real port and the forward goes through
 * the full middleware stack.
 */
import type { AddressInfo } from "net";
import type { Server } from "http";
import request from "supertest";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

import { pool } from "../server/db";
import { seedTestData, cleanupTestData, closeTestServer, getInventoryQty, type TestContext } from "./setup";

const TEST_PREFIX = "aicsrfxfer";

let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let server: Server;
let csrfToken: string;
const savedEnv = { PORT: process.env.PORT, CSRF_ENFORCE: process.env.CSRF_ENFORCE };

beforeAll(async () => {
  process.env.CSRF_ENFORCE = "1";
  ctx = await seedTestData(TEST_PREFIX, { csrfProtection: true });
  await pool.query(`UPDATE users SET chatbot_enabled = true WHERE id = $1`, [ctx.userId]);

  server = await new Promise<Server>((resolve) => {
    const listening = ctx.app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  process.env.PORT = String((server.address() as AddressInfo).port);

  agent = request.agent(ctx.app);
  const login = await agent.post("/api/auth/login").send({
    username: `${TEST_PREFIX}_testuser`,
    password: "testpassword123",
  });
  if (login.status !== 200) throw new Error(`Login failed: ${login.status}`);
  const token = await agent.get("/api/csrf-token");
  csrfToken = token.body.csrfToken;
  if (!csrfToken) throw new Error(`No CSRF token: ${token.status} ${token.text}`);
  const company = await agent
    .post("/api/auth/set-company")
    .set("X-CSRF-Token", csrfToken)
    .send({ companyId: ctx.companyId });
  if (company.status !== 200) throw new Error(`set-company failed: ${company.status} ${company.text}`);
  // Switching company may rotate the token.
  csrfToken = (await agent.get("/api/csrf-token")).body.csrfToken;
}, 120000);

afterAll(async () => {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await pool.query(`DELETE FROM ai_action_log WHERE company_id = $1`, [ctx.companyId]).catch(() => undefined);
  await pool.query(`DELETE FROM canonical_stock_movement_audit WHERE company_id = $1`, [ctx.companyId]);
  await pool.query(`DELETE FROM canonical_stock_movement_requests WHERE company_id = $1`, [ctx.companyId]);
  await pool.query(`DELETE FROM canonical_stock_movements WHERE company_id = $1`, [ctx.companyId]);
  await cleanupTestData(TEST_PREFIX);
  closeTestServer();
}, 60000);

describe("POST /api/chatbot/confirm-stock-transfer with CSRF enforced", () => {
  it("creates the transfer through the forwarded request", async () => {
    const stockItemId = ctx.stockItemIds[0];
    const sourceBefore = await getInventoryQty(ctx.locationId, stockItemId);
    const destinationBefore = await getInventoryQty(ctx.location2Id, stockItemId);

    const response = await agent
      .post("/api/chatbot/confirm-stock-transfer")
      .set("X-CSRF-Token", csrfToken)
      .send({
        sourceLocationId: ctx.locationId,
        destinationLocationId: ctx.location2Id,
        items: [{ stockItemId, quantity: "1" }],
        notes: "AI confirmed transfer",
        date: new Date().toISOString().split("T")[0],
      });

    expect(response.status, response.text).toBe(200);
    expect(response.body.success).toBe(true);
    expect(await getInventoryQty(ctx.locationId, stockItemId)).toBeCloseTo(sourceBefore - 1, 4);
    expect(await getInventoryQty(ctx.location2Id, stockItemId)).toBeCloseTo(destinationBefore + 1, 4);
  });
});
