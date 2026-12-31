/** Receiving a sack through the web routes: external sacks from draft to shop floor, and factory sacks to a paid or returned truck. */
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { loadingWithBales, postedTrip } from "./helpers/dispatchFlowFixture";
import { getCompanyBusinessDate } from "../server/lib/dateUtils";

const SACK = "/api/retail/sack-intake";
const FLAGS = ["CONFIRMATION", "SUBMISSION", "OFFLOAD", "PAIRED_PAYMENT", "REVERSAL"];
const today = getCompanyBusinessDate(null);

beforeEach(() => FLAGS.forEach((flag) => vi.stubEnv(`RETAIL_SACK_${flag}_ENABLED`, "true")));
afterEach(() => vi.unstubAllEnvs());

async function shop(w: FactoryWorld, companyId: number) {
  const supplierId = await w.one(
    `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Bale House', '') RETURNING id`,
    [companyId, `${w.tag}SU`]
  );
  const place = (name: string) =>
    w.one(`INSERT INTO locations (company_id, code, name) VALUES ($1, $2, $3) RETURNING id`, [
      companyId,
      `${w.tag}${name.slice(0, 3)}`,
      name,
    ]);
  return { supplierId, receiving: await place("Receiving"), floor: await place("Floor") };
}
const contents = {
  kind: "append",
  source: "manual",
  expectedVersion: 0,
  lines: [
    {
      name: "Shirt",
      quantity: 10,
      category: "Clothing",
      brand: "Other / No Brand",
      size: "One Size",
      color: "Default",
      sellingPrice: 5,
      sku: "",
      barcode: "",
      imageUrls: [],
    },
  ],
};

describe("a sack bought outside the group", () => {
  it("is drafted, counted, costed, submitted and moved to the shop floor", () =>
    withFactoryWorld(async (w) => {
      await w.q(`UPDATE companies SET company_type = 'retail' WHERE id = $1`, [w.companyId]);
      const { supplierId, receiving, floor } = await shop(w, w.companyId);
      const draft = {
        sourceType: "external",
        idempotencyKey: `${w.tag}-draft-0001`,
        supplierId,
        locationId: receiving,
        sackReference: "BALE-1",
        invoiceReference: "INV-1",
        invoiceDate: today,
        currency: "USD",
        totalCost: "20.00",
        exchangeRate: "1",
      };
      const created = await w.agent.post(SACK).send(draft);
      expect(created.status, created.text).toBe(201);
      const url = `${SACK}/${created.body.operationId}`;
      expect((await w.agent.post(SACK).send(draft)).status).toBe(200);
      const clash = await w.agent.post(SACK).send({ ...draft, totalCost: "21.00" });
      expect(clash.body.message).toBe("Request already used for different sack details");
      expect((await w.agent.get(`${SACK}/2147481900`)).status).toBe(404);
      expect((await w.agent.get(`${SACK}/abc`)).status).toBe(400);
      expect((await w.agent.get(url)).body).toMatchObject({ confirmationAvailable: true, submissionAvailable: true });

      const counted = await w.agent.post(`${url}/contents`).send({ ...contents, requestId: `${w.tag}-items-1` });
      expect(counted.status, counted.text).toBe(200);
      vi.stubEnv("RETAIL_SACK_CONFIRMATION_ENABLED", "false");
      const confirm = () => w.agent.post(`${url}/confirm`).send({ expectedVersion: 1, confirmNewPayable: true });
      expect((await confirm()).body.message).toContain("Financial sack confirmation is disabled");
      vi.stubEnv("RETAIL_SACK_CONFIRMATION_ENABLED", "true");
      expect((await confirm()).status).toBe(201);
      expect((await confirm()).status).toBe(200);

      const review = (await w.agent.get(`${url}/allocation`)).body;
      const submit = () =>
        w.agent.post(`${url}/submit`).send({
          expectedVersion: review.version,
          allocationFingerprint: review.fingerprint,
          confirmPhysicalCount: true,
        });
      vi.stubEnv("RETAIL_SACK_SUBMISSION_ENABLED", "false");
      expect((await submit()).body.message).toContain("Sack submission is disabled");
      vi.stubEnv("RETAIL_SACK_SUBMISSION_ENABLED", "true");
      expect((await submit()).status).toBe(201);
      expect((await submit()).status).toBe(200);

      const sackId = created.body.operationId;
      const options = await w.agent.get("/api/retail/sack-location-inventory/options").query({ search: "bale-1" });
      expect(options.body).toEqual({ rows: [expect.objectContaining({ id: sackId, supplierId })], nextOffset: null });
      const preview = await w.agent
        .get("/api/retail/sack-offload/preview")
        .query({ companyId: w.companyId, sackIds: String(sackId) });
      expect(preview.status, preview.text).toBe(200);
      const stock = await w.agent.get("/api/retail/sack-location-inventory").query({ sackId });
      const [{ version }] = await w.q<{ version: number }>(
        `SELECT (metadata->>'version')::int AS version FROM retail_stock_operations WHERE id = $1`,
        [sackId]
      );
      expect(stock.status).toBe(200);
      const move = () =>
        w.agent.post("/api/retail/sack-offload").send({
          companyId: w.companyId,
          idempotencyKey: `${w.tag}-offload-1`,
          toLocationId: floor,
          sacks: [{ sackId, expectedVersion: version, mode: "all" }],
        });
      vi.stubEnv("RETAIL_SACK_OFFLOAD_ENABLED", "false");
      expect((await move()).status).toBe(409);
      vi.stubEnv("RETAIL_SACK_OFFLOAD_ENABLED", "true");
      const moved = await move();
      expect(moved.status, moved.text).toBeLessThan(300);
      const history = await w.agent.get(`${url}/offloads`).query({ companyId: w.companyId });
      expect(JSON.stringify(history.body)).toContain(String(floor));
      expect(
        await w.q(
          `SELECT location_id, quantity::int AS n FROM retail_variant_inventory WHERE company_id = $1 AND quantity > 0`,
          [w.companyId]
        )
      ).toEqual([{ location_id: floor, n: 10 }]);
    }));

  it("can be discarded while it is a draft, and invoices of many sacks need posting rights", () =>
    withFactoryWorld(async (w) => {
      await w.q(`UPDATE companies SET company_type = 'retail' WHERE id = $1`, [w.companyId]);
      const { supplierId, receiving } = await shop(w, w.companyId);
      const invoice = {
        sourceType: "external_invoice",
        idempotencyKey: `${w.tag}-invoice-1`,
        supplierId,
        locationId: receiving,
        invoiceReference: "INV-9",
        invoiceDate: today,
        subtotalCents: 3000,
        chargesCents: 300,
        totalCents: 3300,
        sacks: [
          { sackReference: "S-1", name: "Shirts", articleCode: "SH", goodsCostCents: 1000 },
          { sackReference: "S-2", name: "Shoes", articleCode: "SO", goodsCostCents: 2000 },
        ],
      };
      vi.stubEnv("RETAIL_SACK_CONFIRMATION_ENABLED", "false");
      expect((await w.agent.post(SACK).send(invoice)).status).toBe(409);
      vi.stubEnv("RETAIL_SACK_CONFIRMATION_ENABLED", "true");
      const wrongTotal = await w.agent.post(SACK).send({ ...invoice, subtotalCents: 2999 });
      expect(wrongTotal.status).toBe(400);
      const saved = await w.agent.post(SACK).send(invoice);
      expect(saved.status, saved.text).toBe(201);
      const costs = await w.q<{ cost: string }>(
        `SELECT metadata->>'totalCost' AS cost FROM retail_stock_operations
          WHERE company_id = $1 AND operation_type = 'pending_sack' ORDER BY id`,
        [w.companyId]
      );
      expect(costs.map((row) => Number(row.cost))).toEqual([11.5, 21.5]);

      const draft = await w.agent.post(SACK).send({
        sourceType: "external",
        idempotencyKey: `${w.tag}-draft-0002`,
        supplierId,
        locationId: receiving,
        sackReference: "BALE-2",
        invoiceReference: "INV-2",
        invoiceDate: today,
        currency: "USD",
        totalCost: "5.00",
        exchangeRate: "1",
      });
      const discard = (expectedVersion: number) =>
        w.agent.post(`${SACK}/${draft.body.operationId}/discard`).send({ expectedVersion });
      expect((await discard(7)).status).toBe(409);
      expect((await discard(0)).status).toBe(200);
      const [row] = await w.q<{ status: string }>(
        `SELECT metadata->>'status' AS status FROM retail_stock_operations WHERE id = $1`,
        [draft.body.operationId]
      );
      expect(row.status).toBe("discarded");
      const cashier = await w.agentFor("POS");
      expect((await cashier.get(SACK)).status).toBe(403);
      const manager = await w.agentFor("Manager");
      expect((await manager.get(SACK)).status).toBe(403);
      await w.q(`UPDATE user_company_roles SET assigned_location_id = $2 WHERE user_id = $1`, [w.userId, receiving]);
      expect((await w.agent.get(SACK)).body.message).toContain("Unrestricted Retail administrator access");
    }));
});

describe("a sack from the group's factory", () => {
  async function receivedTruck(w: FactoryWorld) {
    const { orderId, customerId, bales } = await loadingWithBales(w, ["100.00", "200.00"]);
    const trip = await postedTrip(
      w,
      orderId,
      bales.map((bale) => bale.reference)
    );
    const retail = await w.one(
      `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'retail', 'USD') RETURNING id`,
      [`${w.tag}RT`]
    );
    const { supplierId, receiving } = await shop(w, retail);
    await w.setRole("Owner");
    await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Owner')`, [
      w.userId,
      retail,
    ]);
    expect((await w.agent.post("/api/auth/set-company").send({ companyId: retail })).status).toBe(200);
    const candidates = () =>
      w.agent.get(`${SACK}/factory-candidates`).query({ factoryCompanyId: w.companyId, reference: bales[0].reference });
    const found = await candidates();
    expect(found.body, found.text).toMatchObject([
      { orderId, customerId, payableCost: "100.00", customerName: "Truck Customer" },
    ]);
    const linked = await w.agent.post(`${SACK}/factory-link`).send({
      factoryCompanyId: w.companyId,
      customerId,
      supplierId,
      receivingLocationId: receiving,
      orderId,
      dispatchId: trip.dispatchId,
      baleId: bales[0].baleId,
      expectedRevision: found.body[0].revision,
      expectedSourceFingerprint: found.body[0].sourceFingerprint,
      expectedPayableCost: "100.00",
      confirmCounterparty: true,
    });
    expect(linked.status, linked.text).toBe(200);
    expect((await candidates()).body).toEqual([]);
    const reservations = await w.agent.get(`${SACK}/reservations`);
    expect(reservations.body, reservations.text).toHaveLength(1);
    const draft = await w.agent.post(SACK).send({
      sourceType: "factory",
      reservationId: linked.body.destinationReservationId,
      idempotencyKey: `${w.tag}-receive-1`,
    });
    const url = `${SACK}/${draft.body.operationId}`;
    const confirmed = await w.agent.post(`${url}/confirm`).send({ expectedVersion: 0, confirmNewPayable: true });
    expect(confirmed.status, confirmed.text).toBe(201);
    return { retail, supplierId, url, sackId: Number(draft.body.operationId) };
  }
  const owed = async (w: FactoryWorld, retail: number, supplierId: number) => {
    const [row] = await w.q<{ total: string }>(
      `SELECT COALESCE(SUM(credit_amount - debit_amount), 0)::text AS total FROM voucher_entries WHERE company_id = $1 AND supplier_id = $2`,
      [retail, supplierId]
    );
    return Number(row.total);
  };

  it("is linked, received, paid in both companies and the payment reversed", () =>
    withFactoryWorld(async (w) => {
      const { retail, supplierId, url, sackId } = await receivedTruck(w);
      expect(await owed(w, retail, supplierId)).toBe(100);
      const review = await w.agent.get(`${url}/factory-reconciliation`);
      expect(review.status, review.text).toBe(200);
      const cash = (companyId: number) =>
        w.one(
          `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, 'USD cash', 'Cash') RETURNING id`,
          [companyId, `${w.tag}CSH`]
        );
      const payment = {
        requestKey: randomUUID(),
        paymentDate: today,
        amount: "40.15",
        transferReference: "TRANSFER-0003",
        confirmationEvidence: "Both transfers cleared on bank statements",
        factoryCash: { type: "cash", id: await cash(w.companyId) },
        retailCash: { type: "cash", id: await cash(retail) },
        allocations: [{ receiptId: sackId, amount: "40.15" }],
        confirmFactoryReceipt: true,
        confirmRetailPayment: true,
      };
      const pay = () => w.agent.post(`${url}/factory-payment`).send(payment);
      const paid = await pay();
      expect(paid.status, paid.text).toBe(201);
      expect((await pay()).body).toMatchObject({ paymentId: paid.body.paymentId, replayed: true });
      expect(await owed(w, retail, supplierId)).toBe(59.85);
      const undo = await w.agent.post(`${url}/factory-payment/${paid.body.paymentId}/reverse`).send({
        requestKey: randomUUID(),
        reversalDate: today,
        reason: "Bank returned the transfer",
        confirmFactoryReversal: true,
        confirmRetailReversal: true,
      });
      expect(undo.status, undo.text).toBe(201);
      expect(await owed(w, retail, supplierId)).toBe(100);
    }));

  it("is taken back together with the truck", () =>
    withFactoryWorld(async (w) => {
      const { retail, supplierId, url } = await receivedTruck(w);
      const review = await w.agent.get(`${url}/factory-correction`);
      expect(review.body, review.text).toMatchObject({ factoryStatus: "POSTED", totalBales: 2 });
      const reverse = (reviewFingerprint: string) =>
        w.agent.post(`${url}/factory-correction`).send({
          requestKey: "0f0e1c52-8a86-4a0e-9a3b-0c7d5e0f1a2b",
          reviewFingerprint,
          reason: "Truck came back full",
          confirmAllReceipts: true,
          confirmFactoryReversal: true,
        });
      expect((await reverse("a".repeat(64))).status).toBe(409);
      const done = await reverse(review.body.reviewFingerprint);
      expect(done.status, done.text).toBe(201);
      expect((await reverse(review.body.reviewFingerprint)).status).toBe(200);
      expect(await owed(w, retail, supplierId)).toBe(0);
    }));
});
