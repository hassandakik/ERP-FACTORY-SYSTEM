/**
 * The last PATCH /api/vouchers/:id/transfer handler (vouchers/transfer/transfer.ts)
 * against PostgreSQL in one rolled-back transaction per test.
 *
 * The exact-value edit route and the stock-transfer lifecycle route are
 * registered first and answer every stock-transfer voucher, so this handler
 * only sees unknown vouchers and other voucher types (pinned over HTTP). Its
 * request validation and its guard for a Stock Transfer voucher that would
 * reach it anyway are exercised by invoking the registered handler directly.
 */
import type { Express } from "express";
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { item, nextSeq, voucher } from "./helpers/voucherReadFixture";
import { registerVoucherTransferOnlyRoutes } from "../server/routes/vouchers/transfer/transfer";
import { defined } from "@shared/defined";

type Handler = (req: unknown, res: unknown) => Promise<unknown>;
let legacyHandler: Handler | null = null;
registerVoucherTransferOnlyRoutes({
  patch: (_path: string, ...chain: unknown[]) => {
    legacyHandler = chain[chain.length - 1] as Handler;
  },
} as Express);

async function direct(
  w: FactoryWorld,
  id: number | string,
  body: Record<string, unknown>,
  companyId: number | null = w.companyId
) {
  let status = 200;
  let payload: unknown;
  const res = {
    status(code: number) {
      status = code;
      return res;
    },
    json(value: unknown) {
      payload = value;
      return res;
    },
  };
  const session = { currentCompanyId: companyId, currentRole: "Admin", userId: w.userId, username: w.username };
  await defined(legacyHandler, "legacyHandler")({ params: { id: String(id) }, body, session }, res);
  return { status, body: payload as Record<string, unknown> };
}

async function transferVoucher(w: FactoryWorld) {
  const shop = await w.one(`INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Shop') RETURNING id`, [
    w.companyId,
    `${w.tag}SH${nextSeq()}`,
  ]);
  const id = await voucher(w, "Stock Transfer", { total: "10" });
  const coat = await item(w, "Coat");
  await w.q(
    `INSERT INTO stock_transfer_vouchers (voucher_id, source_location_id, destination_location_id) VALUES ($1, $2, $3)`,
    [id, w.locationId, shop]
  );
  const body = {
    sourceLocationId: w.locationId,
    destinationLocationId: shop,
    items: [{ stockItemId: coat, quantity: "3", rate: "5" }],
  };
  return { id, body };
}

const header = async (w: FactoryWorld, id: number) =>
  (await w.q(`SELECT total_amount::text AS t, description FROM vouchers WHERE id = $1`, [id]))[0];

describe("PATCH /api/vouchers/:id/transfer over HTTP", () => {
  it("answers unknown vouchers and other voucher types from the last handler", async () => {
    await withFactoryWorld(async (w) => {
      const { body } = await transferVoucher(w);
      const http = (id: number, payload: Record<string, unknown> = body) =>
        w.agent.patch(`/api/vouchers/${id}/transfer`).send(payload);
      expect((await http(2147483000)).status).toBe(404);
      const journal = await voucher(w, "Journal");
      const res = await http(journal);
      expect([res.status, res.body.message]).toEqual([400, "This endpoint only updates Stock Transfer vouchers"]);
      expect((await http(journal, { ...body, items: [] })).body.message).toBe("At least one item is required");
      const noLocations = await http(journal, { ...body, sourceLocationId: null });
      expect(noLocations.body.message).toBe("Source and destination locations are required");
    });
  });
});

describe("last transfer handler invoked directly", () => {
  it("validates the id, items and locations and refuses unknown and non-transfer vouchers", async () => {
    await withFactoryWorld(async (w) => {
      const { id, body } = await transferVoucher(w);
      expect((await direct(w, "abc", body)).body.message).toBe("Invalid voucher ID");
      expect((await direct(w, id, { ...body, items: "x" })).status).toBe(400);
      expect((await direct(w, id, { ...body, destinationLocationId: 0 })).status).toBe(400);
      expect((await direct(w, 2147483000, body)).status).toBe(404);
      const journal = await voucher(w, "Journal");
      expect((await direct(w, journal, body)).status).toBe(400);
    });
  });

  it("answers another company's voucher exactly like a missing one", async () => {
    await withFactoryWorld(async (w) => {
      const { id, body } = await transferVoucher(w);
      const other = await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
        [`${w.tag}OC`]
      );
      // A Journal and a Stock Transfer of the other company both get the plain 404,
      // so the reply reveals neither that they exist nor their type.
      const foreignJournal = await w.one(`UPDATE vouchers SET company_id = $1 WHERE id = $2 RETURNING id`, [
        other,
        await voucher(w, "Journal"),
      ]);
      await w.q(`UPDATE vouchers SET company_id = $1 WHERE id = $2`, [other, id]);
      for (const target of [foreignJournal, id]) {
        expect(await direct(w, target, body)).toEqual({ status: 404, body: { message: "Voucher not found" } });
      }
      const noCompany = await direct(w, foreignJournal, body, null);
      expect(noCompany).toEqual({ status: 400, body: { message: "No company selected" } });
    });
  });

  it("refuses a Stock Transfer voucher with 409 and changes nothing", async () => {
    await withFactoryWorld(async (w) => {
      const { id, body } = await transferVoucher(w);
      const before = await header(w, id);
      const res = await direct(w, id, body);
      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/stock transfer lifecycle/);
      expect(await header(w, id)).toEqual(before);
    });
  });
});

describe("PATCH /api/vouchers/:id on a transfer whose draft holds charges", () => {
  const stored = async (w: FactoryWorld, id: number) =>
    (await w.q(`SELECT voucher_date::text AS date, description, optional FROM vouchers WHERE id = $1`, [id]))[0];
  const draft = async (w: FactoryWorld, charges: object | null) => {
    const { id } = await transferVoucher(w);
    await w.q(`UPDATE vouchers SET optional = true, description = 'Before' WHERE id = $1`, [id]);
    await w.q(
      `UPDATE stock_transfer_vouchers
          SET inventory_applied = false, charge_lifecycle = $2::jsonb
        WHERE voucher_id = $1`,
      [id, charges && JSON.stringify(charges)]
    );
    const send = (payload: Record<string, unknown>) => w.agent.patch(`/api/vouchers/${id}`).send(payload);
    return { id, send };
  };

  it("checks the version without saving the notes, and refuses another date", async () => {
    await withFactoryWorld(async (w) => {
      const { id, send } = await draft(w, { status: "draft", revision: 1 });
      const before = await stored(w, id);

      const same = await send({ description: "After", totalAmount: "10" });
      expect([same.status, same.body.description, typeof same.body.editVersion]).toEqual([200, "Before", "string"]);
      expect(await stored(w, id)).toEqual(before);

      const stale = await send({ description: "After", totalAmount: "10", expectedVersion: "out-of-date" });
      expect(stale.status).toBe(409);

      const moved = await send({ voucherDate: "2026-01-02", totalAmount: "10" });
      expect([moved.status, moved.body.message]).toEqual([409, "Keep the original date when editing a charged draft."]);
      expect(await stored(w, id)).toEqual(before);
    });
  });

  it("saves the notes as usual when the draft holds no charges", async () => {
    await withFactoryWorld(async (w) => {
      const { id, send } = await draft(w, null);
      const saved = await send({ description: "After", totalAmount: "10" });
      expect([saved.status, saved.body.description]).toEqual([200, "After"]);
      expect(await stored(w, id)).toMatchObject({ description: "After", optional: true });
    });
  });
});
