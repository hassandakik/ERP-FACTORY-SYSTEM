/**
 * Pressing Scan over HTTP through the real app in a rolled-back world: every
 * pressing API sits behind the Stock Entry "Pressing Machines" Factory tab,
 * scan access follows the company role, a supervisor can delete a scan
 * without typing a reason and return it later with its original operator and
 * time (both audited), and the history report, worker scoreboard, hourly
 * targets, options and saved views are company-, role- and Beirut-scoped.
 */
import { afterAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import type request from "supertest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { closeTestServer } from "./setup";

type Agent = ReturnType<typeof request.agent>;
const BASE = "/api/factory/pressing-machines";
// 2026-11-10 is a Tuesday; Beirut is UTC+2 in November.
const DAY = "2026-11-10";
const NEXT_DAY = "2026-11-11";

afterAll(() => closeTestServer());

async function userIdOf(agent: Agent): Promise<string> {
  const me = await agent.get("/api/auth/me");
  return String(me.body.id);
}

async function bale(w: FactoryWorld, suffix: string, kg = "40", article = "ART-1", product = "Shirts") {
  const ref = `${w.tag}${suffix}`;
  const id = await w.one(
    `INSERT INTO factory_bales (company_id, bale_code, reference_number, article_code, product_name, weight_kg, status)
     VALUES ($1, $2, $2, $3, $4, $5, 'PENDING_PRESSING') RETURNING id`,
    [w.companyId, ref, article, product, kg]
  );
  return { id, ref };
}

async function station(agent: Agent) {
  const activated = await agent.post(`${BASE}/activate`).send({});
  expect(activated.status, activated.text).toBe(200);
  return activated.body.assignment as { assignmentId: number; machineId: number };
}

async function scan(agent: Agent, assignment: { assignmentId: number; machineId: number }, ref: string) {
  return agent.post(`${BASE}/confirm`).send({
    barcode: ref,
    requestId: randomUUID(),
    assignmentId: assignment.assignmentId,
    machineId: assignment.machineId,
    deviceCapturedAt: new Date().toISOString(),
  });
}

/** A confirmation at a fixed instant, on the admin's station, attributed to `userId`. */
async function seeded(
  w: FactoryWorld,
  template: { machine_id: number },
  userId: string,
  confirmedAt: string,
  options: { kg?: string; article?: string; product?: string; suffix: string }
) {
  const target = await bale(w, options.suffix, options.kg, options.article, options.product);
  // A confirmation's session must belong to the same operator, assignment and machine.
  let [own] = await w.q<{ assignment_id: number; session_id: number }>(
    `SELECT s.assignment_id, s.id AS session_id FROM factory_pressing_sessions s
     WHERE s.company_id = $1 AND s.machine_id = $2 AND s.user_id = $3 LIMIT 1`,
    [w.companyId, template.machine_id, userId]
  );
  if (!own) {
    const assignmentId = await w.one(
      `INSERT INTO factory_pressing_assignments (company_id, machine_id, user_id, assigned_by)
       VALUES ($1, $2, $3, $3) RETURNING id`,
      [w.companyId, template.machine_id, userId]
    );
    const sessionId = await w.one(
      `INSERT INTO factory_pressing_sessions (company_id, machine_id, assignment_id, user_id)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [w.companyId, template.machine_id, assignmentId, userId]
    );
    own = { assignment_id: assignmentId, session_id: sessionId };
  }
  return w.one(
    `INSERT INTO factory_pressing_confirmations
       (company_id, machine_id, session_id, assignment_id, user_id, bale_id, reference_number, article_code,
        product_name, weight_kg, machine_name_snapshot, timezone_name, production_date, confirmed_at, request_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'Pressing Scan', 'Asia/Beirut',
             (($11::timestamptz) AT TIME ZONE 'Asia/Beirut')::date, $11::timestamptz, $12)
     RETURNING id`,
    [
      w.companyId,
      template.machine_id,
      own.session_id,
      own.assignment_id,
      userId,
      target.id,
      target.ref,
      options.article ?? "ART-1",
      options.product ?? "Shirts",
      options.kg ?? "40",
      confirmedAt,
      randomUUID(),
    ]
  );
}

async function adminTemplate(w: FactoryWorld) {
  const assignment = await station(w.agent);
  const first = await bale(w, "TPL");
  const confirmed = await scan(w.agent, assignment, first.ref);
  expect(confirmed.status, confirmed.text).toBe(201);
  const [template] = await w.q<{ machine_id: number; session_id: number; assignment_id: number }>(
    `SELECT machine_id, session_id, assignment_id FROM factory_pressing_confirmations WHERE id = $1`,
    [confirmed.body.id]
  );
  // The template scan is "now"; voiding it keeps it out of the fixed-day figures.
  expect((await w.agent.post(`${BASE}/confirmations/${confirmed.body.id}/void`).send({})).status).toBe(200);
  return template;
}

async function pressingWorker(w: FactoryWorld, username: string, role = "User", displayName?: string) {
  const id = String(
    (await w.q<{ id: string }>(`INSERT INTO users (username, password) VALUES ($1, 'x') RETURNING id`, [username]))[0]
      .id
  );
  await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, $3)`, [id, w.companyId, role]);
  if (displayName) {
    await w.q(`INSERT INTO factory_user_profiles (company_id, user_id, display_name) VALUES ($1, $2, $3)`, [
      w.companyId,
      id,
      displayName,
    ]);
  }
  return id;
}

describe("Pressing Scan access", () => {
  it("puts every pressing API behind the Stock Entry Pressing Machines tab", () =>
    withFactoryWorld(async (w) => {
      const worker = await w.agentFor("Worker");
      const workerId = await userIdOf(worker);
      const me = await worker.get(`${BASE}/me`);
      expect(me.status, me.text).toBe(200);
      expect(me.body).toMatchObject({ canScan: true, canManage: false });

      await w.q(
        `INSERT INTO factory_user_profiles (company_id, user_id, display_name, hidden_cost_fields)
         VALUES ($1, $2, 'Hidden', ARRAY['hide_tab_stockentry_pressing_machines'])
         ON CONFLICT (company_id, user_id) DO UPDATE SET hidden_cost_fields = EXCLUDED.hidden_cost_fields`,
        [w.companyId, workerId]
      );
      for (const [method, path] of [
        ["get", `${BASE}/me`],
        ["post", `${BASE}/activate`],
        ["get", `${BASE}/report`],
        ["get", `${BASE}/report/worker-totals`],
        ["post", `${BASE}/confirmations/1/void`],
      ] as const) {
        const denied = await worker[method](path).send({});
        expect([denied.status, denied.body.code], path).toEqual([403, "FACTORY_TAB_ACCESS_DENIED"]);
      }
    }));

  it("lets scanning roles activate one station while read-only roles only view", () =>
    withFactoryWorld(async (w) => {
      for (const role of ["View Only", "Create Only", "ERP Tester"]) {
        const agent = await w.agentFor(role);
        const me = await agent.get(`${BASE}/me`);
        expect([me.status, me.body.canScan, me.body.canManage], role).toEqual([200, false, false]);
        const refused = await agent.post(`${BASE}/activate`).send({});
        // Create Only is already stopped by the app-wide verified-create guard.
        expect(refused.status, role).toBe(403);
        expect(["PRESSING_WRITE_DENIED", "BUSINESS_ACTION_NOT_VERIFIED"], role).toContain(refused.body.code);
        expect((await agent.get(`${BASE}/me`)).body.assignment, role).toBeNull();
      }
      // View Only reviews the whole company's pressing history but never edits targets.
      const viewer = await w.agentFor("View Only");
      const adminId = await userIdOf(w.agent);
      expect((await viewer.get(`${BASE}/report?userId=${adminId}`)).status).toBe(200);
      expect((await viewer.get(`${BASE}/report/options`)).body.canViewAll).toBe(true);
      expect((await viewer.get(`${BASE}/report/hourly-targets`)).body.canEdit).toBe(false);
      for (const role of ["Owner", "Developer"]) {
        const me = await (await w.agentFor(role)).get(`${BASE}/me`);
        expect(me.body, role).toMatchObject({ canScan: true, canManage: true });
      }
      const worker = await w.agentFor("Worker");
      const first = await station(worker);
      const again = await station(worker);
      expect(again.assignmentId).toBe(first.assignmentId);
    }));
});

describe("Pressing corrections", () => {
  it("deletes a scan without a typed reason and returns it with its original operator and time", () =>
    withFactoryWorld(async (w) => {
      const worker = await w.agentFor("Worker");
      const workerId = await userIdOf(worker);
      const target = await bale(w, "R1", "45.5");
      const confirmed = await scan(worker, await station(worker), target.ref);
      expect(confirmed.status, confirmed.text).toBe(201);
      const original = confirmed.body;

      // Only Admin and Owner correct scans.
      expect((await worker.post(`${BASE}/confirmations/${original.id}/void`).send({})).status).toBe(403);
      expect(
        (await (await w.agentFor("Manager")).post(`${BASE}/confirmations/${original.id}/void`).send({})).status
      ).toBe(403);

      const voided = await w.agent.post(`${BASE}/confirmations/${original.id}/void`).send({});
      expect(voided.status, voided.text).toBe(200);
      const again = await w.agent.post(`${BASE}/confirmations/${original.id}/void`).send({});
      expect([again.status, again.body.code]).toEqual([409, "PRESSING_ALREADY_VOIDED"]);

      const [voidCorrection] = (await w.agent.get(`${BASE}/corrections?confirmationId=${original.id}`)).body;
      expect(voidCorrection).toMatchObject({
        action: "VOID",
        reason: "Deleted from active pressing scans by supervisor",
      });
      const [voidAudit] = await w.q<{ changes: { reason?: unknown } }>(
        `SELECT changes FROM audit_log WHERE table_name = 'factory_pressing_confirmations' AND record_id = $1
           AND company_id = $2 AND changes ? 'voidedAt'`,
        [original.id, w.companyId]
      );
      expect(voidAudit.changes.reason).toEqual({ old: null, new: "Deleted from active pressing scans by supervisor" });

      // The voided scan is listed with a Return action and leaves the production totals.
      const voidedReport = await w.agent.get(`${BASE}/report?status=voided&search=${target.ref}`);
      expect(voidedReport.body.rows).toEqual([
        expect.objectContaining({ id: original.id, canReturn: true, voidedAt: expect.any(String) }),
      ]);
      expect(voidedReport.body.summary).toMatchObject({ totalBales: 0, totalKg: "0.000", voidedBales: 1 });

      // Returning it keeps the worker as operator and the original time, not the supervisor's.
      const restored = await w.agent.post(`${BASE}/confirmations/${original.id}/restore`).send({});
      expect(restored.status, restored.text).toBe(200);
      const [row] = await w.q<{ confirmed_at: Date }>(
        `SELECT user_id, weight_kg::text AS kg, confirmed_at, production_date::text AS day, voided_at
         FROM factory_pressing_confirmations WHERE id = $1`,
        [restored.body.confirmationId]
      );
      expect(row).toMatchObject({ user_id: workerId, kg: "45.500", day: original.productionDate, voided_at: null });
      expect(new Date(row.confirmed_at).toISOString()).toBe(original.confirmedAt);
      const corrections = (await w.agent.get(`${BASE}/corrections?confirmationId=${original.id}`)).body;
      expect(corrections.find((c: { action: string }) => c.action === "RECONFIRM")).toMatchObject({
        replacementConfirmationId: restored.body.confirmationId,
      });
      const audits = await w.q(
        `SELECT 1 FROM audit_log WHERE table_name = 'factory_pressing_confirmations' AND record_id = $1 AND company_id = $2`,
        [restored.body.confirmationId, w.companyId]
      );
      expect(audits.length).toBeGreaterThanOrEqual(1);

      const twice = await w.agent.post(`${BASE}/confirmations/${original.id}/restore`).send({});
      expect([twice.status, twice.body.code]).toEqual([409, "PRESSING_ALREADY_CONFIRMED"]);
      const active = await w.agent.post(`${BASE}/confirmations/${restored.body.confirmationId}/restore`).send({});
      expect([active.status, active.body.code]).toEqual([409, "PRESSING_NOT_VOIDED"]);
      const after = await w.agent.get(`${BASE}/report?status=voided&search=${target.ref}`);
      expect(after.body.rows[0]).toMatchObject({ id: original.id, canReturn: false });
    }));

  it("audits each confirmation and refuses unknown barcodes", () =>
    withFactoryWorld(async (w) => {
      const assignment = await station(w.agent);
      const target = await bale(w, "A1");
      const confirmed = await scan(w.agent, assignment, target.ref);
      expect(confirmed.status, confirmed.text).toBe(201);
      expect(confirmed.body.deviceCapturedAt).toEqual(expect.any(String));
      const audits = await w.q(
        `SELECT 1 FROM audit_log WHERE table_name = 'factory_pressing_confirmations' AND record_id = $1`,
        [confirmed.body.id]
      );
      expect(audits).toHaveLength(1);
      const unknown = await scan(w.agent, assignment, `${w.tag}NOPE`);
      expect([unknown.status, unknown.body.code]).toEqual([404, "PRESSING_BALE_NOT_FOUND"]);
    }));
});

describe("Pressing history report", () => {
  it("filters by Beirut date and minute, KG, article and search, pages on a frozen cutoff and condenses", () =>
    withFactoryWorld(async (w) => {
      const template = await adminTemplate(w);
      const adminId = await userIdOf(w.agent);
      const at = (iso: string, suffix: string, options: { kg?: string; article?: string; product?: string } = {}) =>
        seeded(w, template, adminId, iso, { suffix, ...options });
      // Beirut 08:05:00, 09:00:30, 14:30:40 on DAY, and 00:30 on NEXT_DAY (still DAY in UTC).
      const early = await at("2026-11-10T06:05:00Z", "E1");
      const nine = await at("2026-11-10T07:00:30Z", "E2", { kg: "45.5", article: "MIX-9", product: "Jeans 100%" });
      const late = await at("2026-11-10T12:30:40Z", "E3", { product: "Shirts B" });
      const midnight = await at("2026-11-10T22:30:00Z", "E4");
      const report = async (query: string) => {
        const res = await w.agent.get(`${BASE}/report?status=active&${query}`);
        expect(res.status, `${query}: ${res.text}`).toBe(200);
        return res.body;
      };
      const ids = (body: { rows: Array<{ id: number }> }) => body.rows.map((row) => row.id).sort((a, b) => a - b);

      const day = await report(`from=${DAY}&to=${DAY}`);
      expect(ids(day)).toEqual([early, nine, late]);
      expect(day.rows.every((row: { productionDate: string }) => row.productionDate === DAY)).toBe(true);
      expect((await report(`from=${NEXT_DAY}&to=${NEXT_DAY}`)).rows.map((r: { id: number }) => r.id)).toEqual([
        midnight,
      ]);
      // The ending minute is inclusive: 14:30 includes 14:30:40, 14:29 does not.
      expect(ids(await report(`from=${DAY}&fromTime=09:00&to=${DAY}&toTime=14:30`))).toEqual([nine, late]);
      expect(ids(await report(`from=${DAY}&fromTime=09:00&to=${DAY}&toTime=14:29`))).toEqual([nine]);
      for (const invalid of [
        "fromTime=09:00",
        `from=${NEXT_DAY}&to=${DAY}`,
        `from=${DAY}&fromTime=15:00&to=${DAY}&toTime=09:00`,
      ]) {
        const refused = await w.agent.get(`${BASE}/report?${invalid}`);
        expect(refused.status, invalid).toBe(400);
      }

      expect(ids(await report(`from=${DAY}&to=${DAY}&weightKg=45.5`))).toEqual([nine]);
      expect(ids(await report(`from=${DAY}&to=${DAY}&articleCode=mix`))).toEqual([nine]);
      expect(ids(await report(`from=${DAY}&to=${DAY}&search=${encodeURIComponent("100%")}`))).toEqual([nine]);
      expect(ids(await report(`from=${DAY}&to=${DAY}&search=${encodeURIComponent("%")}`))).toEqual([nine]);

      // The interval to the previous accepted scan on the machine ignores the visible filter.
      const nineRow = (await report(`from=${DAY}&fromTime=09:00&to=${DAY}&toTime=09:00`)).rows[0];
      expect(Number(nineRow.secondsSincePrevious)).toBe(3330);

      // Pages are frozen at the first page's cutoff: a later scan never shifts them.
      const asOf = "2026-11-10T23:00:00Z";
      const page1 = await report(`from=${DAY}&to=${NEXT_DAY}&limit=2&page=1&asOf=${asOf}`);
      await at("2026-11-10T23:30:00Z", "E5");
      const page2 = await report(`from=${DAY}&to=${NEXT_DAY}&limit=2&page=2&asOf=${asOf}`);
      expect(page1.total).toBe(4);
      expect([...ids(page1), ...ids(page2)].sort((a, b) => a - b)).toEqual([early, nine, late, midnight]);

      // Condensed rows group by day, operator, article and bale name, counting bales and KG.
      const condensed = await report(`from=${DAY}&to=${DAY}&mode=condensed`);
      expect(
        condensed.rows.map((row: { productName: string; bales: number; weightKg: string }) => [
          row.productName,
          row.bales,
          row.weightKg,
        ])
      ).toEqual(
        expect.arrayContaining([
          ["Shirts", 1, "40.000"],
          ["Shirts B", 1, "40.000"],
          ["Jeans 100%", 1, "45.500"],
        ])
      );
      expect(condensed.total).toBe(3);
    }));

  it("scopes workers to their own rows and keeps the dashboard across operators when filtering one", () =>
    withFactoryWorld(async (w) => {
      const template = await adminTemplate(w);
      const worker = await w.agentFor("Worker");
      const workerId = await userIdOf(worker);
      const adminId = await userIdOf(w.agent);
      await seeded(w, template, workerId, "2026-11-10T07:00:00Z", { suffix: "W1" });
      await seeded(w, template, adminId, "2026-11-10T08:00:00Z", { suffix: "W2" });

      const own = await worker.get(`${BASE}/report?from=${DAY}&to=${DAY}`);
      expect(own.body.rows.map((row: { operatorUserId: string }) => row.operatorUserId)).toEqual([workerId]);
      expect(own.body.rows[0].operatorName).toBe("Display name not set");
      const forbidden = await worker.get(`${BASE}/report?userId=${adminId}`);
      expect([forbidden.status, forbidden.body.code]).toEqual([403, "PRESSING_REPORT_FORBIDDEN"]);

      const filtered = await w.agent.get(`${BASE}/report?from=${DAY}&to=${DAY}&userId=${workerId}`);
      expect(filtered.body.summary.totalBales).toBe(1);
      expect(filtered.body.overview.totalBales).toBe(2);
    }));
});

describe("Pressing worker scoreboard and hourly targets", () => {
  it("counts only the P1-P3 worker logins for one Beirut day, never voided scans", () =>
    withFactoryWorld(async (w) => {
      const template = await adminTemplate(w);
      const p1 = await pressingWorker(w, " p1 ", "User", "Ali");
      const p2 = await pressingWorker(w, "P2", "Normal User");
      const p3 = await pressingWorker(w, "P3", "Manager");
      await seeded(w, template, p1, "2026-11-10T06:30:00Z", { suffix: "S1" });
      await seeded(w, template, p1, "2026-11-10T07:30:00Z", { suffix: "S2", kg: "45.5" });
      const voided = await seeded(w, template, p1, "2026-11-10T08:30:00Z", { suffix: "S3" });
      expect((await w.agent.post(`${BASE}/confirmations/${voided}/void`).send({})).status).toBe(200);
      await seeded(w, template, p2, "2026-11-10T22:30:00Z", { suffix: "S4" });
      await seeded(w, template, p3, "2026-11-10T06:45:00Z", { suffix: "S5" });

      const totals = await (await w.agentFor("Worker")).get(`${BASE}/report/worker-totals?day=${DAY}`);
      expect(totals.status, totals.text).toBe(200);
      expect(totals.body.workers).toEqual([
        { userId: p1, name: "Ali", totalBales: 2, totalKg: "85.500" },
        { userId: p2, name: "Display name not set", totalBales: 0, totalKg: "0.000" },
      ]);
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Beirut" }).format(new Date());
      const current = await w.agent.get(`${BASE}/report/worker-totals`);
      expect(current.body).toMatchObject({ day: today, serverToday: today });
      expect((await w.agent.get(`${BASE}/report/worker-totals?day=2026-02-30`)).status).toBe(400);

      const options = await w.agent.get(`${BASE}/report/options`);
      expect(options.body.canViewAll).toBe(true);
      expect(options.body.operators).toEqual(
        expect.arrayContaining([expect.objectContaining({ userId: p1, isPressingWorker: true })])
      );
    }));

  it("lets only target editors set a single day's hour, leaving other days unchanged", () =>
    withFactoryWorld(async (w) => {
      const template = await adminTemplate(w);
      const p1 = await pressingWorker(w, "P1");
      await seeded(w, template, p1, "2026-11-10T07:15:00Z", { suffix: "H1", kg: "45.5" });
      const worker = await w.agentFor("Worker");

      const view = await worker.get(`${BASE}/report/hourly-targets?day=${DAY}`);
      expect(view.status, view.text).toBe(200);
      expect(view.body.canEdit).toBe(false);
      // Beirut 09:00 is 07:00Z in November.
      const nineAm = view.body.hours.find(
        (hour: { hourStart: string; userId: string }) =>
          new Date(hour.hourStart).toISOString() === "2026-11-10T07:00:00.000Z" && hour.userId === p1
      );
      expect(nineAm).toMatchObject({ bales: 1, kg: "45.500" });

      const denied = await worker
        .put(`${BASE}/report/hourly-targets`)
        .send({ day: DAY, hour: 9, targetKgPerHour: 500 });
      expect(denied.status).toBe(403);
      expect(
        (await w.agent.put(`${BASE}/report/hourly-targets`).send({ day: DAY, hour: 17, targetKgPerHour: 500 })).status
      ).toBe(400);
      const saved = await w.agent
        .put(`${BASE}/report/hourly-targets`)
        .send({ day: DAY, hour: 9, targetKgPerHour: 500 });
      expect(saved.status, saved.text).toBe(200);

      const edited = await w.agent.get(`${BASE}/report/hourly-targets?day=${DAY}`);
      expect(edited.body.canEdit).toBe(true);
      expect(edited.body.hourlyTargetsKg["9"]).toBe(500);
      const other = await w.agent.get(`${BASE}/report/hourly-targets?day=${NEXT_DAY}`);
      expect(other.body.hourlyTargetsKg["9"]).not.toBe(500);
    }));
});

describe("Pressing saved views", () => {
  it("keeps saved views per user and company, with one default", () =>
    withFactoryWorld(async (w) => {
      const view = (name: string, isDefault: boolean, filters: Record<string, unknown> = {}) => ({
        name,
        mode: "detailed",
        isDefault,
        filters: { status: "active", ...filters },
        visibleColumns: ["referenceNumber", "weightKg"],
      });
      const first = await w.agent.post(`${BASE}/report/views`).send(view("Morning", true));
      expect(first.status, first.text).toBe(200);
      const second = await w.agent.post(`${BASE}/report/views`).send(view("Evening", true));
      expect(second.status, second.text).toBe(200);
      const mine = (await w.agent.get(`${BASE}/report/views`)).body as Array<{ name: string; isDefault: boolean }>;
      expect(mine.filter((v) => v.isDefault).map((v) => v.name)).toEqual(["Evening"]);
      expect(
        (await w.agent.post(`${BASE}/report/views`).send({ ...view("Bad", false), visibleColumns: ["password"] }))
          .status
      ).toBe(400);

      const worker = await w.agentFor("Worker");
      expect((await worker.get(`${BASE}/report/views`)).body).toEqual([]);
      const adminId = await userIdOf(w.agent);
      expect((await worker.post(`${BASE}/report/views`).send(view("Spy", false, { userId: adminId }))).status).toBe(
        403
      );
      expect((await worker.post(`${BASE}/report/views/${first.body.id}/remove`).send({})).status).toBe(404);
    }));
});
