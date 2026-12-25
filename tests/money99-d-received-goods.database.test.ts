/** Received goods set aside as optional, transfer costs by role, and trading between two companies of one owner. */
import { describe, expect, it } from "vitest";

import { registerOffloadOptionalToggle } from "../server/routes/debug/registerOffloadOptionalToggle";
import { rowInserter } from "./helpers/insertRow";
import { receivedBales } from "./helpers/money99CContainer";
import { routeAlone } from "./helpers/money99aRoute";
import { ledgerOf } from "./helpers/money99aVoucher";
import { stockRows } from "./helpers/money99bStock";
import { strangerCompany } from "./helpers/money99dAlone";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("a received container", () => {
  it("set aside as optional takes its bales out of stock, and brought back returns them once", () =>
    withFactoryWorld(async (w) => {
      const b = await receivedBales(w);
      await w.q("UPDATE inventory SET quantity = 10, total_value = 700 WHERE company_id = $1", [w.companyId]);
      const toggle = (optional: boolean) =>
        routeAlone(w, registerOffloadOptionalToggle)
          .post(`/api/offloads/${b.offloadId}/toggle-optional`)
          .send({ optional });
      const aside = await toggle(true);
      expect(aside.status, aside.text).toBe(200);
      expect(aside.body).toMatchObject({ optional: true, replayed: false });
      expect((await b.stock()).quantity).toBe(0);
      expect((await toggle(false)).body).toMatchObject({ optional: false, replayed: false });
      expect((await toggle(false)).body).toMatchObject({ optional: false, replayed: true });
      expect(await b.stock()).toEqual({ quantity: 10, value: 700 });
    }));

  it("refuses one request key for two different changes", () =>
    withFactoryWorld(async (w) => {
      const b = await receivedBales(w);
      await w.q("UPDATE inventory SET quantity = 10, total_value = 700 WHERE company_id = $1", [w.companyId]);
      const toggle = (optional: boolean) =>
        routeAlone(w, registerOffloadOptionalToggle)
          .post(`/api/offloads/${b.offloadId}/toggle-optional`)
          .send({ optional, clientRequestId: `${w.tag}-toggle-1` });
      expect((await toggle(true)).status).toBe(200);
      const reused = await toggle(false);
      expect(reused.status, reused.text).toBe(409);
      expect((await b.stock()).quantity).toBe(0);
    }));
});

describe("a stock transfer with costs", () => {
  it("is refused for a clerk without company rights, and moves nothing", () =>
    withFactoryWorld(
      async (w) => {
        const s = await stockRows(w);
        const [item, shop] = [await s.item("Bale"), await s.place("Shop")];
        await s.hold(w.locationId, item, "10", "5", "50");
        const clerk = await w.agentFor("Sales");
        const charge = {
          description: "Truck",
          debitAccountId: await ledgerOf(w, "TRUCK", "Expense"),
          creditAccountId: await ledgerOf(w, "TILL", "Cash"),
          amount: "5",
          currency: "USD",
          fxRateToUsd: "1",
        };
        const res = await clerk.post("/api/stock-transfer-orders").send({
          sourceLocationId: w.locationId,
          destinationLocationId: shop,
          voucherDate: "2026-05-04",
          items: [{ stockItemId: item, quantity: "2" }],
          charges: [charge],
          clientRequestId: `${w.tag}-transfer`,
        });
        expect(res.status, res.text).toBe(403);
        expect((await s.balance(w.locationId, item)).quantity).toBe(10);
      },
      { companyType: "erp" }
    ));
});

describe("trading between two companies of one owner", () => {
  it("is set up in one request with accounts, but no vouchers", () =>
    withFactoryWorld(
      async (w) => {
        const destinationCompanyId = await strangerCompany(w);
        const owner = await w.agentFor("Owner");
        const [user] = await w.q<{ id: string }>(
          "SELECT user_id AS id FROM user_company_roles WHERE company_id = $1 AND role = 'Owner' ORDER BY id DESC LIMIT 1",
          [w.companyId]
        );
        await rowInserter(w.one)("user_company_roles", {
          user_id: user.id,
          company_id: destinationCompanyId,
          role: "Owner",
        });
        const res = await owner
          .post("/api/intercompany-container-trading/relationships/auto")
          .send({ destinationCompanyId });
        expect(res.status, res.text).toBeLessThan(300);
        const vouchers = await w.q("SELECT id FROM vouchers WHERE company_id = ANY($1)", [
          [w.companyId, destinationCompanyId],
        ]);
        expect(vouchers).toEqual([]);
      },
      { companyType: "properties" }
    ));
});
