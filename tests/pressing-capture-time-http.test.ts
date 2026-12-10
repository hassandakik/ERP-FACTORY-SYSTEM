/**
 * Audit S-15: a pressing scan queued offline is dated when it was captured, not
 * when it reaches the server. POST /api/factory/pressing-machines/confirm through
 * the real app against PostgreSQL (rolled back).
 *
 * The device time is trusted within bounds (at most two minutes ahead of the
 * server, at most 36 hours old). Outside them the scan is dated on receipt and
 * flagged `server_fallback`. The server receipt time is always kept.
 */
import { afterAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import type request from "supertest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { closeTestServer } from "./setup";

type Agent = ReturnType<typeof request.agent>;
const BASE = "/api/factory/pressing-machines";
const HOUR = 60 * 60 * 1000;

afterAll(() => closeTestServer());

function beirutDate(instant: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Beirut",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

async function bale(w: FactoryWorld, suffix: string) {
  const ref = `${w.tag}${suffix}`;
  await w.one(
    `INSERT INTO factory_bales (company_id, bale_code, reference_number, article_code, product_name, weight_kg, status)
     VALUES ($1, $2, $2, 'ART-1', 'Shirts', '40', 'PENDING_PRESSING') RETURNING id`,
    [w.companyId, ref]
  );
  return ref;
}

async function scanAt(agent: Agent, assignment: { assignmentId: number; machineId: number }, ref: string, at: Date) {
  return agent.post(`${BASE}/confirm`).send({
    barcode: ref,
    requestId: randomUUID(),
    assignmentId: assignment.assignmentId,
    machineId: assignment.machineId,
    deviceCapturedAt: at.toISOString(),
  });
}

async function stored(w: FactoryWorld, id: number) {
  const [row] = await w.q<{
    confirmed_at: Date;
    received_at: Date;
    confirmed_at_source: string;
    production_date: string;
  }>(
    `SELECT confirmed_at, received_at, confirmed_at_source, production_date::text AS production_date
       FROM factory_pressing_confirmations WHERE id = $1`,
    [id]
  );
  return row;
}

describe("pressing scan capture time", () => {
  it("dates a queued scan by its device capture time and keeps the receipt time", () =>
    withFactoryWorld(async (w) => {
      const activated = await w.agent.post(`${BASE}/activate`).send({});
      expect(activated.status, activated.text).toBe(200);
      const assignment = activated.body.assignment as { assignmentId: number; machineId: number };

      // Captured 30 hours ago (always another Beirut day), synced now.
      const captured = new Date(Date.now() - 30 * HOUR);
      captured.setMilliseconds(0);
      const before = Date.now();
      const response = await scanAt(w.agent, assignment, await bale(w, "LATE"), captured);
      expect(response.status, response.text).toBe(201);
      expect(response.body).toMatchObject({
        confirmedAt: captured.toISOString(),
        confirmedAtSource: "device",
        productionDate: beirutDate(captured),
      });

      const row = await stored(w, response.body.id);
      expect(new Date(row.confirmed_at).toISOString()).toBe(captured.toISOString());
      expect(row.confirmed_at_source).toBe("device");
      expect(row.production_date).toBe(beirutDate(captured));
      expect(new Date(row.received_at).getTime()).toBeGreaterThanOrEqual(before - 1000);
    }));

  it("falls back to the receipt time and flags a device time that is too old or in the future", () =>
    withFactoryWorld(async (w) => {
      const activated = await w.agent.post(`${BASE}/activate`).send({});
      expect(activated.status, activated.text).toBe(200);
      const assignment = activated.body.assignment as { assignmentId: number; machineId: number };

      for (const [suffix, at] of [
        ["OLD", new Date(Date.now() - 37 * HOUR)],
        ["FUT", new Date(Date.now() + 1 * HOUR)],
      ] as const) {
        const before = Date.now();
        const response = await scanAt(w.agent, assignment, await bale(w, suffix), at);
        expect(response.status, response.text).toBe(201);
        expect(response.body.confirmedAtSource).toBe("server_fallback");
        const row = await stored(w, response.body.id);
        expect(row.confirmed_at_source).toBe("server_fallback");
        const confirmedMs = new Date(row.confirmed_at).getTime();
        expect(confirmedMs).toBeGreaterThanOrEqual(before - 1000);
        expect(confirmedMs).toBeLessThanOrEqual(Date.now() + 1000);
        expect(new Date(row.confirmed_at).toISOString()).toBe(new Date(row.received_at).toISOString());
        expect(row.production_date).toBe(beirutDate(new Date(confirmedMs)));
      }
    }));
});
