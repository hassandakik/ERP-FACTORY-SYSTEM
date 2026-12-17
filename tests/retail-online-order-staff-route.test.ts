/**
 * Retail online-order staff inbox and decision routes
 * (server/routes/retailOnlineOrderStaffRoutes.ts) over HTTP on the full test
 * app with real sessions, the real retail-company guard, the canonical
 * active-company permission context and PostgreSQL.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";

import { pool } from "../server/db";
import { mayManageOnlineOrders } from "../server/services/retail/onlineOrderStaffInbox";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { createRoleUser, signInAs, signInRole, type Agent } from "./helpers/routeCoverageSession";

const PREFIX = "rostaff";
const endpoint = "/api/retail/online-orders";
let ctx: TestContext;
let owner: Agent;
let ownerId: string;

async function deleteOnlineOrders(companyId: number) {
  await pool.query("DELETE FROM retail_online_whatsapp_outbox WHERE company_id=$1", [companyId]);
  await pool.query("DELETE FROM retail_online_order_decisions WHERE company_id=$1", [companyId]);
  await pool.query("DELETE FROM retail_online_allocations WHERE company_id=$1", [companyId]);
  await pool.query("DELETE FROM retail_online_orders WHERE company_id=$1", [companyId]);
}

beforeAll(async () => {
  ctx = await seedTestData(PREFIX);
  await deleteOnlineOrders(ctx.companyId);
  await pool.query("UPDATE companies SET company_type='retail' WHERE id=$1", [ctx.companyId]);
  const created = await createRoleUser(ctx, PREFIX, "Owner");
  ownerId = created.userId;
  owner = await signInAs(ctx, created.username);
}, 60000);

afterAll(async () => {
  if (ctx) {
    await deleteOnlineOrders(ctx.companyId);
    await cleanupTestData(PREFIX);
  }
  closeTestServer();
});

/** An order of the fixture company; `expired` puts its hold in the past. */
async function order(customer: string, expired: boolean, minutesAgo = 0): Promise<string> {
  const created = await pool.query<{ id: string }>(
    `INSERT INTO retail_online_orders
       (company_id, request_id, request_hash, customer_name, phone, area, fulfillment, created_at, expires_at)
     VALUES ($1, gen_random_uuid(), 'staff-route-test', $2, '+96170123456', 'Beirut', 'pickup',
             statement_timestamp() - interval '2 days' - make_interval(mins => $4::int),
             statement_timestamp() + CASE WHEN $3 THEN interval '-1 day' ELSE interval '1 day' END)
     RETURNING id`,
    [ctx.companyId, customer, expired, minutesAgo]
  );
  return created.rows[0].id;
}

async function decisions(orderId: string) {
  const rows = await pool.query<{ actor_id: string; decision: string; reason: string | null }>(
    "SELECT actor_id, decision, reason FROM retail_online_order_decisions WHERE company_id=$1 AND order_id=$2",
    [ctx.companyId, orderId]
  );
  return rows.rows;
}

/** An Owner who signed in and whose canonical company role was then changed. */
async function ownerChangedAfterSignIn(change: (userId: string) => Promise<unknown>): Promise<Agent> {
  const { username, userId } = await createRoleUser(ctx, PREFIX, "Owner");
  const agent = await signInAs(ctx, username);
  await change(userId);
  return agent;
}

describe("retail online order staff access", () => {
  it("requires session Owner/Admin and rechecks canonical active-company access", async () => {
    await order("Hidden customer", false);
    expect((await ctx.agent.get(endpoint)).status).toBe(401);
    for (const role of ["POS", "View Only", "Create Only", "Manager", "ERP Tester"]) {
      const agent = await signInRole(ctx, PREFIX, role);
      expect((await agent.get(endpoint)).status, role).toBe(403);
    }
    const changed = [
      await ownerChangedAfterSignIn((userId) =>
        pool.query("UPDATE user_company_roles SET role='View Only' WHERE user_id=$1 AND company_id=$2", [
          userId,
          ctx.companyId,
        ])
      ),
      await ownerChangedAfterSignIn((userId) =>
        pool.query("UPDATE user_company_roles SET assigned_location_id=$3 WHERE user_id=$1 AND company_id=$2", [
          userId,
          ctx.companyId,
          ctx.locationId,
        ])
      ),
      await ownerChangedAfterSignIn((userId) =>
        pool.query("UPDATE user_company_roles SET pos_view_only=true WHERE user_id=$1 AND company_id=$2", [
          userId,
          ctx.companyId,
        ])
      ),
      await ownerChangedAfterSignIn((userId) =>
        pool.query("DELETE FROM user_company_roles WHERE user_id=$1 AND company_id=$2", [userId, ctx.companyId])
      ),
    ];
    for (const agent of changed) {
      const response = await agent.get(endpoint);
      expect(response.status).toBe(403);
      expect(response.body.orders).toBeUndefined();
    }
    // The canonical context of another company never manages this one.
    const context = { companyId: ctx.companyId, role: "Owner", assignedLocationId: null, posViewOnly: false };
    expect(mayManageOnlineOrders(context, ctx.companyId)).toBe(true);
    expect(mayManageOnlineOrders({ ...context, companyId: ctx.companyId + 1 }, ctx.companyId)).toBe(false);
    // A company that is not a retail company is refused before the inbox is read.
    await pool.query("UPDATE companies SET company_type='erp' WHERE id=$1", [ctx.companyId]);
    try {
      const response = await owner.get(endpoint);
      expect(response.status).toBe(403);
      expect(response.body.orders).toBeUndefined();
    } finally {
      await pool.query("UPDATE companies SET company_type='retail' WHERE id=$1", [ctx.companyId]);
    }
  });

  it("uses only active company and bounded strict query, returns no-store", async () => {
    await deleteOnlineOrders(ctx.companyId);
    // 21 expired matches fill page one (20) and leave one for page two.
    const matches: string[] = [];
    for (let index = 0; index < 21; index += 1) matches.push(await order(`Test buyer ${index}`, true, index));
    await order("Test pending buyer", false);
    await order("Other expired buyer", true);
    // A foreign company is refused by the session scope guard, and even the
    // active company is not an accepted query field.
    expect((await owner.get(endpoint + "?companyId=" + (ctx.companyId + 100000))).status).toBe(403);
    expect((await owner.get(endpoint + "?companyId=" + ctx.companyId)).status).toBe(400);
    expect((await owner.get(endpoint + "?page=0")).status).toBe(400);
    const result = await owner.get(endpoint + "?status=expired&page=2&search=test");
    expect(result.status).toBe(200);
    expect(result.headers["cache-control"]).toBe("private, no-store");
    expect(result.body.hasMore).toBe(false);
    expect(result.body.orders.map((row: { id: string }) => row.id)).toEqual([matches[20]]);
    expect(result.body.orders[0]).toMatchObject({ customer_name: "Test buyer 20", status: "expired" });
    const first = await owner.get(endpoint + "?status=expired&page=1&search=test");
    expect(first.body.hasMore).toBe(true);
    expect(first.body.orders).toHaveLength(20);
  });

  it("requires reason to release, rejects forged actor and tenant, maps conflict", async () => {
    const id = await order("Decision customer", false);
    const post = (body: object, orderId = id) => owner.post(endpoint + "/" + orderId + "/decision").send(body);
    expect((await post({ decision: "cancelled" })).status).toBe(400);
    expect((await post({ decision: "approved", companyId: ctx.companyId + 100000, actor: "forged" })).status).toBe(403);
    expect((await post({ decision: "approved", companyId: ctx.companyId, actor: "forged" })).status).toBe(400);
    expect((await post({ decision: "approved", actor: "forged" })).status).toBe(400);
    expect(await decisions(id)).toEqual([]);
    const rejected = await post({ decision: "rejected", reason: "Not available" });
    expect(rejected.status).toBe(200);
    expect(rejected.body).toMatchObject({ id, status: "rejected" });
    expect(await decisions(id)).toEqual([{ actor_id: ownerId, decision: "rejected", reason: "Not available" }]);
    const conflict = await post({ decision: "approved" });
    expect(conflict.status).toBe(409);
    expect(conflict.body.code).toBe("ORDER_UNAVAILABLE");
    expect((await post({ decision: "approved" }, randomUUID())).status).toBe(409);
  });
});
