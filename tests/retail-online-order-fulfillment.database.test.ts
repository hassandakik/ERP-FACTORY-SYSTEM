/** Shared-catalog orders after checkout: the photo, the staff notification and the sale that completes them. */
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pool } from "../server/db";
import { getCompanyBusinessDate } from "../server/lib/dateUtils";
import { createCatalogLink } from "../server/services/retail/catalogLink";
import { buildOrderPhotoSheet } from "../server/services/retail/onlineOrderPhotoSheet";
import { runOrderNotificationTick } from "../server/services/retail/onlineOrderWhatsAppWorker";
import type { DeliveryResult } from "../server/services/retail/onlineOrderWhatsAppTransport";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { rowInserter } from "./helpers/insertRow";

const SECRET = "catalog-secret-for-tests";

async function shopWorld(world: FactoryWorld) {
  const insert = rowInserter(world.one);
  const { companyId, locationId, agent, q, tag } = world;
  const photo = async (color: string) => {
    const canvas = createCanvas(40, 20);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 40, 20);
    const data = (await canvas.encode("png")).toString("base64");
    const id = await insert("stored_files", {
      company_id: companyId,
      file_data: data,
      file_name: "dress.png",
      file_size: data.length,
      file_type: "image/png",
    });
    return `/api/files/${id}/preview`;
  };
  const productId = await insert("retail_products", {
    company_id: companyId,
    code: `${tag}P`,
    name: "Dress",
    category: "Dresses",
  });
  const variant = async (size: string, price: string, image?: string) => {
    const id = await insert("retail_product_variants", {
      company_id: companyId,
      product_id: productId,
      barcode: `${tag}-${size}`,
      size,
      color: "Red",
      cost: "10",
      selling_price: price,
      image_urls: JSON.stringify(image ? [image] : []),
    });
    await q(
      "INSERT INTO retail_variant_inventory(company_id, variant_id, location_id, quantity, average_cost) VALUES($1,$2,$3,10,10)",
      [companyId, id, locationId]
    );
    return id;
  };
  const order = async (lines: Array<[number, number]>, status = "approved") => {
    const [row] = await q<{ id: string }>(
      `INSERT INTO retail_online_orders(company_id, request_id, request_hash, customer_name, phone, area, fulfillment, status)
       VALUES($1,$2,'h','Mia','+96170123456','Beirut','pickup',$3) RETURNING id`,
      [companyId, randomUUID(), status]
    );
    for (const [variantId, quantity] of lines)
      await q(
        "INSERT INTO retail_online_allocations(company_id, order_id, variant_id, location_id, quantity, unit_price) VALUES($1,$2,$3,$4,$5,40)",
        [companyId, row.id, variantId, locationId, quantity]
      );
    return row.id;
  };
  const open = async () => {
    await world.setRole("Owner");
    expect((await agent.post("/api/auth/set-company").send({ companyId })).status).toBe(200);
    const today = getCompanyBusinessDate(undefined);
    const plan = await agent.get(`/api/retail/financial/inventory-opening/preview?openingDate=${today}`);
    const applied = await agent
      .post("/api/retail/financial/inventory-opening/apply")
      .send({ openingDate: today, planHash: plan.body.planHash, confirm: true });
    expect(applied.status, applied.text).toBe(200);
    const shift = await agent.post("/api/pos/shifts/open").send({ locationId, openingCash: 0 });
    expect(shift.status, shift.text).toBe(200);
    return Number(shift.body.id);
  };
  return { ...world, photo, variant, order, open };
}

const inShop = (work: (w: Awaited<ReturnType<typeof shopWorld>>) => Promise<void>) =>
  withFactoryWorld(async (world) => work(await shopWorld(world)), { companyType: "retail" });

beforeEach(() => vi.stubEnv("SESSION_SECRET", SECRET));
afterEach(() => vi.unstubAllEnvs());

describe("fulfilling an online order at the till", () => {
  it("sells exactly the reserved pieces once, takes them from stock and completes the order", async () => {
    await inShop(async (w) => {
      const small = await w.variant("S", "40");
      const large = await w.variant("L", "30");
      const shiftId = await w.open();
      const orderId = await w.order([
        [small, 2],
        [large, 1],
      ]);
      const body = {
        locationId: w.locationId,
        shiftId,
        onlineOrderId: orderId,
        idempotencyKey: `order-${orderId}`,
        payments: [{ method: "cash", amount: 110, tenderedAmount: 110 }],
        items: [
          { variantId: small, quantity: 2 },
          { variantId: large, quantity: 1 },
        ],
      };
      const sell = (extra: Record<string, unknown> = {}) =>
        w.agent.post("/api/pos/retail/sales").send({ ...body, ...extra });
      const partial = await sell({ items: [{ variantId: small, quantity: 2 }], payments: undefined });
      expect(partial.body.message).toBe("Explicit payment is required for online order fulfillment");
      const wrong = await sell({ items: [{ variantId: small, quantity: 3 }] });
      expect(wrong.body.message).toBe("Online order sale must match the exact reserved location and quantities");

      const sold = await sell();
      expect(sold.status, sold.text).toBe(201);
      expect(Number(sold.body.sale.totalAmount)).toBe(110);
      expect(sold.body.sale.customerName).toBe("Mia");
      expect(
        await w.q(
          "SELECT quantity::float8 AS q FROM retail_variant_inventory WHERE company_id=$1 AND variant_id=ANY($2::int[]) ORDER BY variant_id",
          [w.companyId, [small, large]]
        )
      ).toEqual([{ q: 8 }, { q: 9 }]);
      expect(await w.q("SELECT status, decided_by FROM retail_online_orders WHERE id=$1", [orderId])).toEqual([
        { status: "completed", decided_by: w.userId },
      ]);

      const again = await sell();
      expect([again.status, again.body.replayed]).toEqual([200, true]);
      const other = await sell({ notes: "second try" });
      expect(other.body.message).toBe("Online order location already fulfilled; refresh the inbox");
    });
  });

  it("refuses unknown and unapproved orders, and staff who do not manage the whole company", async () => {
    await inShop(async (w) => {
      const small = await w.variant("S", "40");
      const shiftId = await w.open();
      const pending = await w.order([[small, 1]], "pending");
      const sale = (onlineOrderId: string) => ({
        locationId: w.locationId,
        shiftId,
        onlineOrderId,
        idempotencyKey: `order-${onlineOrderId}`,
        payments: [{ method: "cash", amount: 40, tenderedAmount: 40 }],
        items: [{ variantId: small, quantity: 1 }],
      });
      const send = async (id: string) => (await w.agent.post("/api/pos/retail/sales").send(sale(id))).body.message;
      expect(await send(pending)).toBe("Online order must be approved before fulfillment");
      expect(await send(randomUUID())).toBe("Online order unavailable");
      await w.q("UPDATE user_company_roles SET assigned_location_id=$1 WHERE user_id=$2", [w.locationId, w.userId]);
      const restricted = await w.agent.post("/api/pos/retail/sales").send(sale(pending));
      expect(restricted.status).toBe(403);
      expect(await w.q("SELECT id FROM retail_pos_sales WHERE company_id=$1", [w.companyId])).toEqual([]);
    });
  });
});

describe("order photos", () => {
  it("draws one tile per variant and falls back to text when a photo is missing", async () => {
    await inShop(async (w) => {
      const small = await w.variant("S", "40", await w.photo("#ff0000"));
      const large = await w.variant("L", "30", "/api/files/2147483000/preview");
      const plain = await w.variant("M", "30");
      const single = await buildOrderPhotoSheet(pool, w.companyId, await w.order([[small, 1]]));
      if (!single) throw new Error("no sheet");
      const one = await loadImage(single);
      expect([one.width, one.height]).toEqual([480, 550]);
      const canvas = createCanvas(one.width, one.height);
      canvas.getContext("2d").drawImage(one, 0, 0);
      const [red, green] = canvas.getContext("2d").getImageData(240, 230, 1, 1).data;
      expect(red).toBeGreaterThan(200);
      expect(green).toBeLessThan(60);

      const lines: Array<[number, number]> = [
        [small, 1],
        [large, 2],
        [plain, 1],
      ];
      const sheet = await buildOrderPhotoSheet(pool, w.companyId, await w.order(lines));
      if (!sheet) throw new Error("no sheet");
      const three = await loadImage(sheet);
      expect([three.width, three.height]).toEqual([780, 310]);
      expect(await buildOrderPhotoSheet(pool, w.companyId, await w.order([[plain, 1]]))).toBeNull();
      expect(await buildOrderPhotoSheet(pool, w.companyId, await w.order([[large, 1]]))).toBeNull();
    });
  });

  it("serves a listed variant's photo to a signed link only", async () => {
    await inShop(async (w) => {
      const small = await w.variant("S", "40", await w.photo("#00ff00"));
      const plain = await w.variant("M", "30");
      const key = createCatalogLink(w.companyId, SECRET);
      const get = (query: Record<string, unknown>, link = key) =>
        w.agent.get("/shared-stock/data").set("X-Catalog-Key", link).query(query);
      const photo = await get({ photo: small });
      expect(photo.status).toBe(200);
      expect(photo.type).toMatch(/^image\//);
      expect(photo.headers["cache-control"]).toMatch(/^private, max-age=\d+$/);
      expect((await get({ photo: small, view: "detail" })).status).toBe(200);
      expect((await get({ photo: plain })).status).toBe(404);
      expect((await get({ photo: "x" })).status).toBe(404);
      expect((await get({ photo: small }, `${key}x`)).status).toBe(403);
      const rows = (await get({})).body;
      expect(rows.map((row: { size: string; hasPhoto: boolean }) => [row.size, row.hasPhoto])).toEqual([
        ["M", false],
        ["S", true],
      ]);
    });
  });
});

describe("notifying the shop of new orders", () => {
  const instance = "1234567890";
  const chat = "120363000000000000@g.us";

  it("sends each pending order once, retries what was refused and closes what is stale", async () => {
    await inShop(async (w) => {
      const small = await w.variant("S", "40", await w.photo("#ff0000"));
      const queue = async (status: string, extra: Record<string, unknown> = {}) => {
        const orderId = await w.order([[small, 1]], status);
        const values = { company_id: w.companyId, order_id: orderId, message: `order ${orderId}`, ...extra };
        const names = Object.keys(values);
        await w.q(
          `INSERT INTO retail_online_whatsapp_outbox(${names.join(",")}) VALUES(${names.map((_, i) => `$${i + 1}`).join(",")})`,
          Object.values(values)
        );
        return orderId;
      };
      const state = async (orderId: string) =>
        (
          await w.q(
            "SELECT state, result_code AS code, attempts, provider_message_id AS sent FROM retail_online_whatsapp_outbox WHERE order_id=$1",
            [orderId]
          )
        )[0];
      await w.q(
        `INSERT INTO whatsapp_settings(id, instance_id, api_token, enabled) VALUES(1,$1,'token',true)
         ON CONFLICT (id) DO UPDATE SET instance_id=$1, api_token='token', enabled=true`,
        [instance]
      );
      const env = {
        NODE_ENV: "test",
        RETAIL_ONLINE_WHATSAPP_ENABLED: "true",
        RETAIL_ONLINE_ORDER_COMPANIES: String(w.companyId),
        RETAIL_ONLINE_WHATSAPP_DESTINATIONS: JSON.stringify({
          [w.companyId]: { instanceId: instance, chatId: chat },
        }),
      };
      const { getWaSettings } = await import("../server/services/whatsappSettingsStore");
      const sent: Array<{ message: string; photo: boolean }> = [];
      const tick = (reply: () => Promise<DeliveryResult>, vars: NodeJS.ProcessEnv = env) =>
        runOrderNotificationTick(pool, vars, {
          settings: getWaSettings,
          send: async (_settings, _destination, message, _request, photo) => {
            sent.push({ message, photo: Boolean(photo) });
            return reply();
          },
        });

      const interrupted = await queue("pending", { state: "sending", started_at: "2026-01-01" });
      const decided = await queue("rejected");
      const first = await queue("pending");
      expect(await tick(async () => ({ state: "accepted", code: "provider_accepted", idMessage: "M1" }))).toBe(1);
      expect(sent).toEqual([{ message: `order ${first}`, photo: true }]);
      expect(await state(first)).toEqual({ state: "accepted", code: "provider_accepted", attempts: 1, sent: "M1" });
      expect(await state(interrupted)).toMatchObject({ state: "uncertain", code: "worker_interrupted" });
      expect(await state(decided)).toMatchObject({ state: "skipped", code: "order_no_longer_pending" });

      const busy = await queue("pending");
      const refused = async (): Promise<DeliveryResult> => ({ state: "queued", code: "provider_busy" });
      expect(await tick(refused)).toBe(1);
      expect(await state(busy)).toMatchObject({ state: "queued", attempts: 1 });
      expect(await tick(refused)).toBe(0);
      await w.q("UPDATE retail_online_whatsapp_outbox SET next_attempt_at=now(), attempts=2 WHERE order_id=$1", [busy]);
      await tick(refused);
      expect(await state(busy)).toMatchObject({ state: "failed", code: "provider_busy", attempts: 3 });

      const lost = await queue("pending");
      await tick(() => Promise.reject(new Error("socket closed")));
      expect(await state(lost)).toMatchObject({ state: "uncertain", code: "worker_send_unknown", sent: null });

      const waiting = await queue("pending");
      const accept = async (): Promise<DeliveryResult> => ({
        state: "accepted",
        code: "provider_accepted",
        idMessage: "M",
      });
      expect(await tick(accept, { ...env, RETAIL_ONLINE_WHATSAPP_ENABLED: "false" })).toBe(0);
      await w.q("UPDATE whatsapp_settings SET instance_id='999' WHERE id=1");
      expect(await tick(accept)).toBe(0);
      expect(await state(waiting)).toMatchObject({ state: "queued", attempts: 0 });
    });
  });
});
