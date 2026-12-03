/**
 * V5 proforma close and draft expected-line routes
 * (server/routes/factory/stock-allocation-v5/proforma-update.ts) against the
 * real database.
 *
 * Every refusal leaves the proforma active and the expected lines unchanged.
 * The draft edit touches only DRAFT containers with no scanned bale.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../server/auth", () => ({ requireAuth: (_req: unknown, _res: unknown, next: () => void) => next() }));

import { sql } from "drizzle-orm";
import { db } from "../server/db";
import { registerV5ProformaUpdateRoutes } from "../server/routes/factory/stock-allocation-v5/proforma-update";
import { createProformaLoadingFixture, createRouteHarness } from "./helpers/proformaLoadingFixture";

type Fixture = Awaited<ReturnType<typeof createProformaLoadingFixture>>;
let fx: Fixture;
const call = createRouteHarness(registerV5ProformaUpdateRoutes);
const CLOSE = "/api/factory/v5/proforma/:proformaId/close";
const DRAFT = "/api/factory/v5/proforma/:proformaId/draft-expected-lines";

const rows = (result: unknown) => (result as { rows: Record<string, unknown>[] }).rows;

async function isActive(proformaId: number): Promise<boolean> {
  return rows(await db.execute(sql`SELECT is_active FROM customer_proformas WHERE id = ${proformaId}`))[0]
    .is_active as boolean;
}

beforeAll(async () => {
  fx = await createProformaLoadingFixture("v5pfupd");
});

afterAll(async () => {
  await fx.cleanup();
});

describe("close proforma", () => {
  it("refuses without a company or with an invalid id", async () => {
    expect((await call("PATCH", CLOSE, 0, { params: { proformaId: "1" } })).body.message).toBe("No company selected");
    for (const proformaId of ["0", "abc"]) {
      const response = await call("PATCH", CLOSE, fx.companyId, { params: { proformaId } });
      expect(response).toMatchObject({ statusCode: 400, body: { message: "Invalid proformaId" } });
    }
  });

  it("refuses unknown, unlinked and still-open proformas, leaving them active", async () => {
    expect((await call("PATCH", CLOSE, fx.companyId, { params: { proformaId: "2147483000" } })).statusCode).toBe(404);

    const unlinked = await fx.proforma([{ code: "A", qty: 2 }]);
    const none = await call("PATCH", CLOSE, fx.companyId, { params: { proformaId: String(unlinked) } });
    expect(none.body.message).toMatch(/no linked containers/);
    expect(await isActive(unlinked)).toBe(true);

    const open = await fx.proforma([{ code: "A", qty: 2 }]);
    await fx.loading({ proformaId: open, status: "FINALIZED", kind: "snapshot", expected: [] });
    await fx.loading({ proformaId: open, status: "LOADING", kind: "snapshot", expected: [] });
    const busy = await call("PATCH", CLOSE, fx.companyId, { params: { proformaId: String(open) } });
    expect(busy).toMatchObject({
      statusCode: 400,
      body: { message: "Cannot close proforma while containers are still open." },
    });
    expect(await isActive(open)).toBe(true);
  });

  it("closes once every container is finalized or cancelled, then refuses a second close", async () => {
    const proformaId = await fx.proforma([{ code: "A", qty: 2 }]);
    await fx.loading({ proformaId, status: "FINALIZED", kind: "snapshot", expected: [] });
    await fx.loading({ proformaId, status: "CANCELLED", kind: "snapshot", expected: [] });
    const closed = await call("PATCH", CLOSE, fx.companyId, { params: { proformaId: String(proformaId) } });
    expect(closed.statusCode).toBe(200);
    expect(closed.body.proforma).toMatchObject({ id: proformaId, isActive: false });
    expect(await isActive(proformaId)).toBe(false);
    const again = await call("PATCH", CLOSE, fx.companyId, { params: { proformaId: String(proformaId) } });
    expect(again).toMatchObject({ statusCode: 400, body: { message: "Proforma is already closed" } });
  });
});

describe("draft expected lines", () => {
  let proformaId: number;
  let draftId: number;
  let scannedDraftId: number;
  let loadingId: number;

  beforeAll(async () => {
    proformaId = await fx.proforma([
      { code: "A", qty: 4 },
      { code: "B", qty: 2 },
    ]);
    const expected = [
      { code: "A", qty: 4 },
      { code: "B", qty: 2 },
    ];
    draftId = await fx.loading({ proformaId, status: "DRAFT", kind: "snapshot", expected });
    scannedDraftId = await fx.loading({ proformaId, status: "DRAFT", kind: "snapshot", expected });
    await fx.scan(scannedDraftId, "A");
    loadingId = await fx.loading({ proformaId, status: "LOADING", kind: "snapshot", expected });
  });

  const untouched = { A: 4, B: 2 };

  async function send(body: unknown, id = proformaId, company = fx.companyId) {
    return call("PATCH", DRAFT, company, { params: { proformaId: String(id) }, body });
  }

  it("rejects missing company, bad ids, empty updates and invalid entries without writing", async () => {
    expect((await send({ updates: [{ articleCode: "A", expectedQty: 1 }] }, proformaId, 0)).body.message).toBe(
      "No company selected"
    );
    expect((await send({ updates: [{ articleCode: "A", expectedQty: 1 }] }, 0)).body.message).toBe(
      "Invalid proformaId"
    );
    expect((await send({})).body.message).toMatch(/updates\[\] is required/);
    expect((await send({ updates: [] })).body.message).toMatch(/updates\[\] is required/);
    expect((await send({ updates: [{ expectedQty: 1 }] })).body.message).toMatch(/valid articleCode/);
    for (const expectedQty of [-1, 1.5, "x"]) {
      const response = await send({ updates: [{ articleCode: "A", expectedQty }] });
      expect(response.body.message).toBe('expectedQty for "A" must be a non-negative integer');
    }
    expect(await fx.expectedPlan(draftId)).toEqual(untouched);
  });

  it("refuses unknown and closed proformas and proformas with no editable draft", async () => {
    const update = { updates: [{ articleCode: "A", expectedQty: 1 }] };
    expect((await send(update, 2147483000)).statusCode).toBe(404);

    const closed = await fx.proforma([{ code: "A", qty: 1 }]);
    await db.execute(sql`UPDATE customer_proformas SET is_active = false WHERE id = ${closed}`);
    expect((await send(update, closed)).body.message).toBe("Proforma is closed");

    const started = await fx.proforma([{ code: "A", qty: 1 }]);
    await fx.loading({ proformaId: started, status: "LOADING", kind: "snapshot", expected: [{ code: "A", qty: 1 }] });
    expect((await send(update, started)).body.message).toBe("No draft containers are available to edit.");
  });

  it("updates only unscanned DRAFT containers and ignores unknown articles", async () => {
    const response = await send({
      updates: [
        { articleCode: "A", expectedQty: "6" },
        { articleCode: "Z", expectedQty: 0 },
      ],
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual({ updated: 1, eligibleContainers: 1, articlesEdited: 2 });
    expect(await fx.expectedPlan(draftId)).toEqual({ A: 6, B: 2 });
    expect(await fx.expectedPlan(scannedDraftId)).toEqual(untouched);
    expect(await fx.expectedPlan(loadingId)).toEqual(untouched);
  });
});
