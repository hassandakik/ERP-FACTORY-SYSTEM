/**
 * Order verification and return-to-loading routes
 * (server/routes/factory/customer-orders/verify-recover/verify.ts) against the
 * real database.
 *
 * Refusals (no company, unknown order, wrong status) must leave the order and
 * the factory daybook unchanged. Approval writes exactly one ORDER_VERIFIED
 * entry and sends the invoice to the location's WhatsApp group after the
 * response; returning to loading removes that entry and puts SOLD V5 bales
 * back to RESERVED_FOR_ORDER.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../server/auth", () => ({ requireAuth: (_req: unknown, _res: unknown, next: () => void) => next() }));
const whatsapp = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("../server/services/whatsappService", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  sendWhatsAppFileToChatIdPos: whatsapp.send,
}));

import { sql } from "drizzle-orm";
import { db } from "../server/db";
import { logger } from "../server/lib/logger";
import { registerOrderVerifyRoutes } from "../server/routes/factory/customer-orders/verify-recover/verify";
import { createProformaLoadingFixture, createRouteHarness } from "./helpers/proformaLoadingFixture";

type Fixture = Awaited<ReturnType<typeof createProformaLoadingFixture>>;
let fx: Fixture;
const call = createRouteHarness(registerOrderVerifyRoutes);
const VERIFY = "/api/factory/customer-orders/:id/verify";
const RETURN = "/api/factory/customer-orders/:id/return-to-loading";

const rows = (result: unknown) => (result as { rows: Record<string, unknown>[] }).rows;

async function order(
  status: string,
  extra: { proforma?: number; container?: string; destination?: string; notes?: string } = {}
) {
  const result = await db.execute(sql`INSERT INTO customer_orders
      (company_id, customer_id, order_date, status, proforma_id_used, location_id, container_number, destination,
       container_notes, grand_total)
    VALUES (${fx.companyId}, ${fx.customerId}, '2026-01-01', ${status}, ${extra.proforma ?? null}, ${fx.locationId},
      ${extra.container ?? null}, ${extra.destination ?? null}, ${extra.notes ?? null}, '1250.50') RETURNING id`);
  return Number(rows(result)[0].id);
}

async function snapshot(orderId: number) {
  const o = rows(
    await db.execute(sql`SELECT status, container_notes, verified_at FROM customer_orders WHERE id = ${orderId}`)
  )[0] as { status: unknown; container_notes: unknown; verified_at: unknown };
  const entries = rows(
    await db.execute(sql`SELECT description, amount_usd::text AS amount FROM factory_daybook_entries
    WHERE company_id = ${fx.companyId} AND tx_type = 'ORDER_VERIFIED' AND reference_id = ${orderId}`)
  );
  return { ...o, entries };
}

async function waitFor(check: () => boolean) {
  for (let attempt = 0; attempt < 200 && !check(); attempt += 1)
    await new Promise((resolve) => setTimeout(resolve, 25));
}

beforeAll(async () => {
  fx = await createProformaLoadingFixture("ordverify");
});

beforeEach(() => {
  whatsapp.send.mockReset();
  whatsapp.send.mockResolvedValue(undefined);
});

afterAll(async () => {
  await fx.cleanup();
});

describe("verify refusals", () => {
  it("refuses without a company, for an unknown order and for orders outside verification", async () => {
    const draft = await order("DRAFT");
    const noCompany = await call("POST", VERIFY, 0, { params: { id: String(draft) }, body: { approved: true } });
    expect(noCompany).toMatchObject({ statusCode: 400, body: { message: "No company selected" } });
    const unknown = await call("POST", VERIFY, fx.companyId, {
      params: { id: "2147483000" },
      body: { approved: true },
    });
    expect(unknown.statusCode).toBe(404);
    const wrong = await call("POST", VERIFY, fx.companyId, { params: { id: String(draft) }, body: { approved: true } });
    expect(wrong.statusCode).toBe(400);
    expect(await snapshot(draft)).toMatchObject({ status: "DRAFT", verified_at: null, entries: [] });
  });

  it("rejects unknown body fields before touching the order", async () => {
    const pending = await order("PENDING_VERIFICATION");
    const response = await call("POST", VERIFY, fx.companyId, {
      params: { id: String(pending) },
      body: { approved: true, status: "SOLD" },
    });
    expect(response.statusCode).toBe(400);
    expect((await snapshot(pending)).status).toBe("PENDING_VERIFICATION");
  });
});

describe("verify", () => {
  it("saves notes only when not approved, keeping existing notes when none are sent", async () => {
    const pending = await order("PENDING_VERIFICATION", { notes: "Seal 44" });
    const keep = await call("POST", VERIFY, fx.companyId, { params: { id: String(pending) }, body: {} });
    expect(keep.statusCode).toBe(200);
    expect(keep.body.containerNotes).toBe("Seal 44");
    const replaced = await call("POST", VERIFY, fx.companyId, {
      params: { id: String(pending) },
      body: { approved: false, notes: "Seal 45" },
    });
    expect(replaced.body).toMatchObject({ status: "PENDING_VERIFICATION", containerNotes: "Seal 45" });
    expect((await snapshot(pending)).entries).toEqual([]);
  });

  it("approves once with a single daybook entry and posts the invoice to the WhatsApp group", async () => {
    await db.execute(sql`UPDATE locations SET whatsapp_group_chat_id = 'group-1@g.us' WHERE id = ${fx.locationId}`);
    const pending = await order("PENDING_VERIFICATION", { container: "MSKU1234567", destination: "Beirut" });
    const first = await call("POST", VERIFY, fx.companyId, {
      params: { id: String(pending) },
      body: { approved: true, notes: "Checked" },
    });
    expect(first.statusCode).toBe(200);
    expect(first.body).toMatchObject({ status: "VERIFIED", containerNotes: "Checked" });
    await waitFor(() => whatsapp.send.mock.calls.length > 0);
    expect(whatsapp.send).toHaveBeenCalledTimes(1);
    const [chatId, buffer, fileName, caption] = whatsapp.send.mock.calls[0];
    expect(chatId).toBe("group-1@g.us");
    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(String(fileName)).toMatch(/\.xlsx$/);
    expect(caption).toContain("Container: MSKU1234567");
    expect(caption).toContain("Destination: Beirut");
    expect(caption).toContain("Notes: Checked");
    expect(caption).toContain("Bales loaded: 0");

    // Re-verifying a VERIFIED order replaces, not duplicates, the daybook entry.
    const again = await call("POST", VERIFY, fx.companyId, {
      params: { id: String(pending) },
      body: { approved: true },
    });
    expect(again.statusCode).toBe(200);
    const after = await snapshot(pending);
    expect(after.entries).toEqual([{ description: "Order verified for customer: JNAH Trading", amount: "1250.50" }]);
    expect(after.container_notes).toBe("Checked");
  });

  it("logs and swallows a WhatsApp failure after responding", async () => {
    const errors = vi.spyOn(logger, "error");
    whatsapp.send.mockRejectedValueOnce(new Error("gateway down"));
    const pending = await order("PENDING_VERIFICATION");
    const response = await call("POST", VERIFY, fx.companyId, {
      params: { id: String(pending) },
      body: { approved: true },
    });
    expect(response.statusCode).toBe(200);
    await waitFor(() => errors.mock.calls.some(([message]) => String(message).includes("verify-whatsapp")));
    expect(errors).toHaveBeenCalledWith("[verify-whatsapp] Failed to send Excel to WhatsApp:", {
      error: "gateway down",
    });
    errors.mockRestore();
  });

  it("skips WhatsApp when the order has no location or the location has no group chat", async () => {
    const unplaced = await order("PENDING_VERIFICATION");
    await db.execute(sql`UPDATE customer_orders SET location_id = NULL WHERE id = ${unplaced}`);
    expect(
      (await call("POST", VERIFY, fx.companyId, { params: { id: String(unplaced) }, body: { approved: true } }))
        .statusCode
    ).toBe(200);
    await db.execute(sql`UPDATE locations SET whatsapp_group_chat_id = NULL WHERE id = ${fx.locationId}`);
    const pending = await order("PENDING_VERIFICATION");
    const response = await call("POST", VERIFY, fx.companyId, {
      params: { id: String(pending) },
      body: { approved: true },
    });
    expect(response.statusCode).toBe(200);
    await new Promise((resolve) => setTimeout(resolve, 200));
    // The send runs after the response, so an earlier test's send can still land
    // here under load; only sends for this test's two orders would be a failure.
    const captions = whatsapp.send.mock.calls.map((args) => String(args[3]));
    for (const orderId of [unplaced, pending]) {
      expect(captions.filter((caption) => caption.includes(`Order #${orderId}\n`))).toEqual([]);
    }
  });
});

describe("return to loading", () => {
  it("refuses without a company, for an unknown order and for orders outside verification", async () => {
    const loading = await order("LOADING");
    expect((await call("POST", RETURN, 0, { params: { id: String(loading) } })).statusCode).toBe(400);
    expect((await call("POST", RETURN, fx.companyId, { params: { id: "2147483000" } })).statusCode).toBe(404);
    const wrong = await call("POST", RETURN, fx.companyId, { params: { id: String(loading) } });
    expect(wrong.statusCode).toBe(400);
    expect(wrong.body.message).toMatch(/returned to loading/);
  });

  it("reopens a pending legacy order without touching bales", async () => {
    const pending = await order("PENDING_VERIFICATION");
    await fx.scan(pending, "A");
    await db.execute(sql`UPDATE factory_bales SET status = 'SOLD' WHERE company_id = ${fx.companyId}
      AND id IN (SELECT bale_id FROM customer_order_bales WHERE order_id = ${pending})`);
    const response = await call("POST", RETURN, fx.companyId, { params: { id: String(pending) } });
    expect(response.body).toMatchObject({ status: "LOADING", verifiedAt: null });
    const bale = rows(
      await db.execute(sql`SELECT fb.status FROM factory_bales fb
      JOIN customer_order_bales cob ON cob.bale_id = fb.id WHERE cob.order_id = ${pending}`)
    );
    expect(bale).toEqual([{ status: "SOLD" }]);
  });

  it("reopens a verified V5 order, removing its verification entry and un-selling its bales", async () => {
    const proformaId = await fx.proforma([{ code: "A", qty: 5 }]);
    const pending = await order("PENDING_VERIFICATION", { proforma: proformaId });
    await fx.scan(pending, "A", 2);
    await db.execute(sql`UPDATE factory_bales SET status = 'SOLD' WHERE company_id = ${fx.companyId}
      AND id IN (SELECT bale_id FROM customer_order_bales WHERE order_id = ${pending})`);
    expect(
      (await call("POST", VERIFY, fx.companyId, { params: { id: String(pending) }, body: { approved: true } }))
        .statusCode
    ).toBe(200);
    expect((await snapshot(pending)).entries).toHaveLength(1);

    const response = await call("POST", RETURN, fx.companyId, { params: { id: String(pending) } });
    expect(response.statusCode).toBe(200);
    expect(await snapshot(pending)).toMatchObject({ status: "LOADING", verified_at: null, entries: [] });
    const bales = rows(
      await db.execute(sql`SELECT fb.status FROM factory_bales fb
      JOIN customer_order_bales cob ON cob.bale_id = fb.id WHERE cob.order_id = ${pending}`)
    );
    expect(bales).toEqual([{ status: "RESERVED_FOR_ORDER" }, { status: "RESERVED_FOR_ORDER" }]);
  });
});
