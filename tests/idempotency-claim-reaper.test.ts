/**
 * Audit S-03: idempotency claims stranded in `processing` (a crash between the
 * claim and the recorded response, or any 5xx behind the Phase 5/6 guard) used
 * to block every retry of that identity for ever with "outcome uncertain", with
 * no cleanup job and no admin view.
 *
 * The reaper resolves stale claims as a recorded 409 ACCOUNTING_REQUEST_ABANDONED
 * answer (never a delete, which could let a possibly committed posting run
 * twice), a late real completion still wins, and Admin/Owner get a read-only,
 * company-scoped listing plus an on-demand reap. Real app, real PostgreSQL.
 *
 * Claims here are 20 minutes old and the test reaps at 15, below the 30-minute
 * default of the scheduled sweep, so a sweep from another suite cannot race it.
 */
import request from "supertest";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { pool } from "../server/db";
import {
  ABANDONED_REQUEST_CODE,
  reapStaleIdempotencyClaims,
} from "../server/services/accounting/idempotencyClaimReaper";
import {
  claimVoucherPathRequest,
  completeVoucherPathRequest,
} from "../server/services/accounting/voucher-pathto6-boundary/voucherPathto6Boundary";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const PREFIX = "s03reaper";
const OTHER_PREFIX = "s03reaperx";
const FINGERPRINT = "a".repeat(64);

let ctx: TestContext;
let other: TestContext;
let agent: ReturnType<typeof request.agent>;

async function guard(companyId: number, key: string, ageMinutes: number) {
  await pool.query(
    `INSERT INTO voucher_path_request_guards
       (company_id, idempotency_key, request_kind, request_path, request_fingerprint, state, created_at, updated_at)
     VALUES ($1, $2, 'operational', '/api/erp/rental/payments', $3, 'processing',
             NOW() - make_interval(mins => $4), NOW() - make_interval(mins => $4))`,
    [companyId, key, FINGERPRINT, ageMinutes]
  );
}

async function operational(companyId: number, key: string, ageMinutes: number) {
  await pool.query(
    `INSERT INTO operational_voucher_requests
       (company_id, idempotency_key, request_path, request_fingerprint, state, created_at)
     VALUES ($1, $2, '/api/salary-advances', $3, 'processing', NOW() - make_interval(mins => $4))`,
    [companyId, key, FINGERPRINT, ageMinutes]
  );
}

async function guardRow(companyId: number, key: string) {
  const result = await pool.query<{ state: string; response_status: number | null; response_body: unknown }>(
    `SELECT state, response_status, response_body FROM voucher_path_request_guards
      WHERE company_id = $1 AND idempotency_key = $2`,
    [companyId, key]
  );
  return result.rows[0];
}

beforeAll(async () => {
  ctx = await seedTestData(PREFIX);
  other = await seedTestData(OTHER_PREFIX);
  agent = request.agent(ctx.app) as ReturnType<typeof request.agent>;
  const login = await agent
    .post("/api/auth/login")
    .send({ username: `${PREFIX}_testuser`, password: "testpassword123" });
  if (login.status !== 200) throw new Error(`Login failed: ${login.status} ${login.text}`);
  await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId });
}, 120_000);

afterAll(async () => {
  for (const c of [ctx, other]) {
    if (!c) continue;
    await pool.query(`DELETE FROM voucher_path_request_guards WHERE company_id = $1`, [c.companyId]);
    await pool.query(`DELETE FROM operational_voucher_requests WHERE company_id = $1`, [c.companyId]);
  }
  await cleanupTestData(PREFIX);
  await cleanupTestData(OTHER_PREFIX);
  closeTestServer();
}, 120_000);

describe("stale idempotency claims", () => {
  it("lists, then resolves, only this company's stale claims as abandoned", async () => {
    const staleGuard = `stale-${randomUUID()}`;
    const staleOperational = `stale-op-${randomUUID()}`;
    const fresh = `fresh-${randomUUID()}`;
    const foreign = `foreign-${randomUUID()}`;
    await guard(ctx.companyId, staleGuard, 20);
    await operational(ctx.companyId, staleOperational, 20);
    await guard(ctx.companyId, fresh, 1);
    await guard(other.companyId, foreign, 20);

    const listed = await agent.get("/api/admin/idempotency-claims?staleAfterMinutes=15");
    expect(listed.status, listed.text).toBe(200);
    const stuckKeys = listed.body.stuck.map((row: { idempotencyKey: string }) => row.idempotencyKey);
    expect(stuckKeys).toEqual(expect.arrayContaining([staleGuard, staleOperational]));
    expect(stuckKeys).not.toContain(fresh);
    expect(stuckKeys).not.toContain(foreign);
    // Listing is read-only.
    expect((await guardRow(ctx.companyId, staleGuard)).state).toBe("processing");

    const reaped = await agent.post("/api/admin/idempotency-claims/reap").send({ staleAfterMinutes: 15 });
    expect(reaped.status, reaped.text).toBe(200);
    expect(reaped.body.resolved.map((row: { idempotencyKey: string }) => row.idempotencyKey).sort()).toEqual(
      [staleGuard, staleOperational].sort()
    );
    expect(await guardRow(ctx.companyId, staleGuard)).toMatchObject({
      state: "completed",
      response_status: 409,
      response_body: { code: ABANDONED_REQUEST_CODE },
    });
    expect((await guardRow(ctx.companyId, fresh)).state).toBe("processing");
    expect((await guardRow(other.companyId, foreign)).state).toBe("processing");

    const after = await agent.get("/api/admin/idempotency-claims?staleAfterMinutes=15");
    const abandonedKeys = after.body.abandoned.map((row: { idempotencyKey: string }) => row.idempotencyKey);
    expect(abandonedKeys).toEqual(expect.arrayContaining([staleGuard, staleOperational]));
    expect(after.body.stuck.map((row: { idempotencyKey: string }) => row.idempotencyKey)).not.toContain(staleGuard);
  });

  it("answers a retry of a resolved claim at once, and lets a late real completion replace the marker", async () => {
    const key = `retry-${randomUUID()}`;
    await guard(ctx.companyId, key, 20);
    // The scheduled sweep covers every company.
    const swept = await reapStaleIdempotencyClaims({ staleAfterMinutes: 15 });
    expect(swept.resolved.map((row) => row.idempotencyKey)).toContain(key);

    const started = Date.now();
    const retry = await claimVoucherPathRequest(
      ctx.companyId,
      key,
      "operational",
      "/api/erp/rental/payments",
      FINGERPRINT
    );
    // A stranded claim made this wait 100 x 50 ms and then answer "uncertain".
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(retry).toMatchObject({ kind: "replay", status: 409, body: { code: ABANDONED_REQUEST_CODE } });

    await completeVoucherPathRequest(ctx.companyId, key, 201, { id: 42 }, false);
    expect(await guardRow(ctx.companyId, key)).toMatchObject({
      state: "completed",
      response_status: 201,
      response_body: { id: 42 },
    });
    // A real answer is never overwritten by the reaper.
    expect(
      (await reapStaleIdempotencyClaims({ staleAfterMinutes: 15 })).resolved.map((row) => row.idempotencyKey)
    ).not.toContain(key);
  });

  it("is closed to roles other than Admin and Owner, and to anonymous callers", async () => {
    expect((await request.agent(ctx.app).get("/api/admin/idempotency-claims?staleAfterMinutes=15")).status).toBe(401);
    await pool.query(`UPDATE user_company_roles SET role = 'User' WHERE user_id = $1 AND company_id = $2`, [
      ctx.userId,
      ctx.companyId,
    ]);
    try {
      const user = request.agent(ctx.app);
      await user.post("/api/auth/login").send({ username: `${PREFIX}_testuser`, password: "testpassword123" });
      await user.post("/api/auth/set-company").send({ companyId: ctx.companyId });
      expect((await user.get("/api/admin/idempotency-claims?staleAfterMinutes=15")).status).toBe(403);
      expect((await user.post("/api/admin/idempotency-claims/reap").send({ staleAfterMinutes: 15 })).status).toBe(403);
    } finally {
      await pool.query(`UPDATE user_company_roles SET role = 'Admin' WHERE user_id = $1 AND company_id = $2`, [
        ctx.userId,
        ctx.companyId,
      ]);
    }
  });
});
