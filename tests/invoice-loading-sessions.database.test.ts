/** Loading an invoiced order in several truck sessions: scanning, refusals, totals, reports and the proforma for what is left. */
import type { Response as AgentResponse } from "superagent";
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { loadingWithBales } from "./helpers/dispatchFlowFixture";
import { readWorkbook } from "./helpers/workbookFile";

const MISSING = 2_147_481_900;
const SESSION = "/api/factory/invoice-loading-sessions";
const invoiceUrl = (id: number | string) => `/api/factory/invoices/${id}`;

const binary = (res: AgentResponse, done: (error: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
  res.on("end", () => done(null, Buffer.concat(chunks)));
};
async function invoice(w: FactoryWorld, prices: string[]) {
  const order = await loadingWithBales(w, prices, "FINALIZED");
  const open = (body: object = {}, id: number | string = order.orderId) =>
    w.agent.post(`${invoiceUrl(id)}/loading-sessions`).send(body);
  const scan = (sessionId: number | string, barcode: string) =>
    w.agent.post(`${SESSION}/${sessionId}/scan-bale`).send({ barcode });
  return { ...order, open, scan };
}

describe("loading an invoice", () => {
  it("scans each bale once across sessions and stops when everything is loaded", () =>
    withFactoryWorld(async (w) => {
      const inv = await invoice(w, ["10.00", "20.00"]);
      const [first, second] = inv.bales;
      const refused = async (res: { status: number; body: { message?: string } }, status: number, message: RegExp) => {
        expect(res.status).toBe(status);
        expect(res.body.message).toMatch(message);
      };
      await refused(await inv.open({}, "x"), 400, /Invalid/);
      await refused(await inv.open({}, MISSING), 404, /Invoice not found/);
      await refused(await inv.open({ locationId: MISSING }), 400, /Location not found/);
      const opened = await inv.open({ locationId: w.locationId, truckNo: "KN-1", driverName: "Jo", notes: "Gate 2" });
      expect(opened.status, opened.text).toBe(201);
      expect(opened.body.session).toMatchObject({ status: "OPEN", truckNo: "KN-1", createdByName: w.username });
      const one = opened.body.session.id;

      await refused(await inv.scan("x", first.reference), 400, /Invalid/);
      await refused(await inv.scan(MISSING, first.reference), 404, /Loading session not found/);
      await refused(await inv.scan(one, "NOPE"), 400, /not found in this company's inventory/);
      const stranger = await loadingWithBales(w, ["1.00"]);
      await refused(await inv.scan(one, stranger.bales[0].reference), 400, /is not part of this invoice/);
      const scanned = await inv.scan(one, first.reference.toLowerCase());
      expect(scanned.status, scanned.text).toBe(200);
      expect(scanned.body.loadingBale).toMatchObject({ baleReference: first.reference, scannedByName: w.username });
      expect(scanned.body.summary.totals).toMatchObject({ invoiceBales: 2, alreadyLoaded: 1, remaining: 1 });
      await refused(await inv.scan(one, first.reference), 400, /already been scanned in this session/);

      const two = (await inv.open()).body.session.id;
      await refused(await inv.scan(two, first.reference), 400, /already/);
      expect((await inv.scan(two, second.reference)).status).toBe(200);
      await refused(await inv.open(), 400, /loaded/i);
      const summary = await w.agent.get(`${invoiceUrl(inv.orderId)}/loading-summary`).query({ sessionId: two });
      expect(summary.body.totals).toMatchObject({ alreadyLoaded: 2, remaining: 0 });
      await refused(
        await w.agent.post(`${invoiceUrl(inv.orderId)}/create-remaining-proforma`).send({}),
        400,
        /all lines are fully loaded/
      );

      const remove = (sessionId: number, baleId: number) =>
        w.agent.delete(`${SESSION}/${sessionId}/bales/${baleId}`).send({});
      await refused(await remove(one, second.baleId), 404, /not found in this session/);
      expect((await remove(two, second.baleId)).status).toBe(200);
      expect((await w.agent.post(`${SESSION}/${one}/complete`).send({})).status).toBe(200);
      await refused(await inv.scan(one, second.reference), 400, /already completed/);
      expect((await w.agent.post(`${SESSION}/${two}/cancel`).send({})).status).toBe(200);
      await refused(await inv.scan(two, second.reference), 400, /is cancelled/);
      await refused(await remove(two, second.baleId), 400, /cancelled session/);
    }));

  it("only loads finalized invoices that have bales", () =>
    withFactoryWorld(async (w) => {
      const inv = await invoice(w, ["10.00"]);
      const { id } = (await inv.open()).body.session;
      await w.q(`UPDATE customer_orders SET status = 'VERIFIED' WHERE id = $1`, [inv.orderId]);
      expect((await inv.open()).body.message).toBe("Only FINALIZED invoices can have loading sessions");
      expect((await inv.scan(id, inv.bales[0].reference)).body.message).toBe("Invoice is not finalized");
      await w.q(`UPDATE customer_orders SET status = 'FINALIZED' WHERE id = $1`, [inv.orderId]);
      await w.q(`DELETE FROM customer_order_bales WHERE order_id = $1`, [inv.orderId]);
      expect((await inv.open()).body.message).toBe("This invoice has no bales to load");
    }));
});

it("keeps port staff to the port's own sessions and bales", () =>
  withFactoryWorld(async (w) => {
    const inv = await invoice(w, ["10.00", "20.00"]);
    const port = await w.one(
      `INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Beirut Port Location') RETURNING id`,
      [w.companyId, `${w.tag}BP`]
    );
    const yard = (await inv.open({ locationId: w.locationId })).body.session.id;
    const staff = await w.agentFor("Manager");
    const open = (body: object) => staff.post(`${invoiceUrl(inv.orderId)}/loading-sessions`).send(body);
    const scan = (id: number, barcode: string) => staff.post(`${SESSION}/${id}/scan-bale`).send({ barcode });
    expect((await scan(yard, inv.bales[0].reference)).status).toBe(403);
    expect((await open({ locationId: w.locationId })).status).toBe(403);
    const own = await open({});
    expect(own.body.session, own.text).toMatchObject({ locationId: port });
    expect((await scan(own.body.session.id, inv.bales[0].reference)).status).toBeGreaterThanOrEqual(400);
    await w.q(`UPDATE factory_bales SET erp_location_id = $2 WHERE id = $1`, [inv.bales[0].baleId, port]);
    expect((await scan(own.body.session.id, inv.bales[0].reference)).status).toBe(200);
  }));

describe("loading reports", () => {
  it("list what is loaded and what is left, in Excel and PDF, and turn the rest into a proforma", () =>
    withFactoryWorld(async (w) => {
      const inv = await invoice(w, ["10.00", "20.00", "20.00"]);
      const [first, second, third] = inv.bales;
      await w.q(
        `UPDATE customer_order_bales SET article_code = 'ART-B', bale_name = 'Shirts' WHERE order_id = $1 AND id <> $2`,
        [inv.orderId, first.orderBaleId]
      );
      await w.q(`UPDATE factory_bales SET article_code = 'ART-B', product_name = 'Shirts' WHERE id = ANY($1)`, [
        [second.baleId, third.baleId],
      ]);
      await w.q(
        `INSERT INTO customer_order_lines (order_id, article_code, bale_name, qty, price_per_bale, total_price, total_weight, weight_per_bale)
         VALUES ($1, 'ART-A', 'Rags', 1, 10, 10, 25, 25), ($1, 'ART-B', 'Shirts', 2, 20, 40, 50, 25)`,
        [inv.orderId]
      );
      const { id } = (await inv.open({ truckNo: "KN-1" })).body.session;
      await inv.scan(id, first.reference);
      await inv.scan(id, second.reference);
      const excel = async (url: string) => {
        const res = await w.agent.get(`${url}/export/excel`).buffer(true).parse(binary);
        expect(res.headers["content-type"]).toContain("spreadsheetml");
        const sheets = await readWorkbook(res.body);
        return Object.values(sheets)
          .flat()
          .map((row) => row.join("|"));
      };
      const invoiceRows = await excel(`${invoiceUrl(inv.orderId)}/loading-report`);
      expect(invoiceRows).toEqual(
        expect.arrayContaining([expect.stringContaining("REMAINING BALES TO LOAD  (1 bales)")])
      );
      const remaining = invoiceRows.slice(invoiceRows.findIndex((row) => row.includes("REMAINING BALES")));
      expect(remaining.some((row) => row.includes(third.reference))).toBe(true);
      expect(remaining.some((row) => row.includes(first.reference))).toBe(false);
      expect(remaining.at(-1)).toContain("25.000");
      const sessionRows = await excel(`${SESSION}/${id}`);
      expect(sessionRows.some((row) => row.includes("Total remaining: 1 bales"))).toBe(true);
      expect(sessionRows.some((row) => row.includes("KN-1"))).toBe(true);

      const page = async (url: string, text: string) => {
        const res = await w.agent.get(`${url}/export/pdf`).set("Accept", "text/html");
        expect(res.text).toContain(text);
      };
      await page(`${invoiceUrl(inv.orderId)}/loading-report`, "Total remaining");
      await page(`${SESSION}/${id}`, "Total remaining");
      const pdf = async (url: string) => {
        const res = await w.agent.get(`${url}/export/pdf`).set("Accept", "application/pdf").buffer(true).parse(binary);
        expect(res.headers["content-type"]).toContain("application/pdf");
        expect(res.body.subarray(0, 4).toString()).toBe("%PDF");
      };
      await pdf(`${invoiceUrl(inv.orderId)}/loading-report`);
      await pdf(`${SESSION}/${id}`);

      const rest = await w.agent.post(`${invoiceUrl(inv.orderId)}/create-remaining-proforma`).send({});
      expect(rest.status, rest.text).toBe(200);
      const lines = await w.q(
        `SELECT article_code, quantity::int AS q, price_per_bale::int AS price FROM customer_proforma_lines WHERE proforma_id = $1`,
        [rest.body.proformaId]
      );
      expect(lines).toEqual([{ article_code: "ART-B", q: 1, price: 20 }]);

      await inv.scan(id, third.reference);
      await w.agent.post(`${SESSION}/${id}/complete`).send({});
      const done = await excel(`${invoiceUrl(inv.orderId)}/loading-report`);
      expect(done.some((row) => row.includes("REMAINING BALES TO LOAD  (0 bales)"))).toBe(true);
      expect((await excel(`${SESSION}/${id}`)).some((row) => row.includes("Total remaining"))).toBe(false);
      await pdf(`${invoiceUrl(inv.orderId)}/loading-report`);
      await pdf(`${SESSION}/${id}`);
      await page(`${invoiceUrl(inv.orderId)}/loading-report`, "All bales have been loaded.");
      await page(`${SESSION}/${id}`, "All bales for this invoice have been loaded.");
    }));

  it("answers unknown ids", () =>
    withFactoryWorld(async (w) => {
      for (const [url, status] of [
        [`${invoiceUrl("x")}/loading-report/export/excel`, 400],
        [`${invoiceUrl(MISSING)}/loading-report/export/excel`, 404],
        [`${invoiceUrl(MISSING)}/loading-report/export/pdf`, 404],
        [`${SESSION}/x/export/excel`, 400],
        [`${SESSION}/${MISSING}/export/excel`, 404],
        [`${SESSION}/${MISSING}/export/pdf`, 404],
        [`${invoiceUrl(MISSING)}/loading-summary`, 404],
        [`${invoiceUrl("x")}/loading-summary`, 400],
      ] as const)
        expect([url, (await w.agent.get(url)).status]).toEqual([url, status]);
    }));
});
