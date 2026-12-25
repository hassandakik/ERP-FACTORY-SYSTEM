/** Vouchers that are refused or handled by the workflow that made them, and requests that may be sent again. */
import { describe, expect, it } from "vitest";

import { registerRetailLedgerRoutes } from "../server/routes/stock/retailLedgerRoutes";
import { registerVoucherDeleteRoutes } from "../server/routes/voucher-entries/delete";
import { registerCentralGenericVoucherCreateRoute } from "../server/routes/vouchers/centralGenericVoucherCreateRoute";
import { registerVoucherJournalRoutes } from "../server/routes/vouchers/voucherJournalRoutes";
import { fxDraftWorld, ledgerState, postDirectPayment } from "./helpers/fxWalletDraftWorld";
import { rowInserter } from "./helpers/insertRow";
import { routeAlone, whileFailing } from "./helpers/money99aRoute";
import { asStoredEvidence, ledgerOf, linesOf, voucherOf } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });
const liveVouchers = (w: FactoryWorld) =>
  w.q<{ id: number }>("SELECT id FROM vouchers WHERE company_id = $1 AND deleted_at IS NULL ORDER BY id", [
    w.companyId,
  ]);

describe("a new voucher", () => {
  it("that does not balance is refused with the reason, and nothing is booked", async () => {
    await erp(async (w) => {
      const cash = await ledgerOf(w, "TILL", "Cash");
      const cost = await ledgerOf(w, "COST", "Expense");
      const create = (credit: string) =>
        routeAlone(w, registerCentralGenericVoucherCreateRoute)
          .post("/api/vouchers/with-entries")
          .send({
            clientRequestId: `${w.tag}-generic`,
            voucher: {
              voucherNumber: `${w.tag}JV`,
              voucherType: "Journal",
              voucherDate: "2026-06-15",
              optional: false,
            },
            entries: [
              { ledgerAccountId: cost, debitAmount: "25", creditAmount: "0" },
              { ledgerAccountId: cash, debitAmount: "0", creditAmount: credit },
            ],
          });
      const refused = await create("24");
      expect([refused.status, refused.body.code]).toEqual([400, "POSTING_UNBALANCED"]);
      expect(await liveVouchers(w)).toEqual([]);
      const created = await create("25");
      expect(created.status, JSON.stringify(created.body)).toBe(200);
      expect(await linesOf(w, created.body.voucher.id)).toEqual([
        [cost, "25.00", "0.00"],
        [cash, "0.00", "25.00"],
      ]);
    });
  });
});

describe("deleting a voucher", () => {
  const remove = (w: FactoryWorld, id: number) =>
    routeAlone(w, registerVoucherDeleteRoutes).delete(`/api/vouchers/${id}`);

  it("of an FX wallet payment also returns the euros to the wallet", async () => {
    await withFactoryWorld(async (w) => {
      const id = await postDirectPayment(w, await fxDraftWorld(w));
      expect((await ledgerState(w)).settlements).toBe(1);
      const res = await remove(w, id);
      expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
      expect((await ledgerState(w)).settlements).toBe(0);
      expect((await liveVouchers(w)).map((row) => row.id)).not.toContain(id);
    });
  });

  it("of a retail sale without its posting evidence is refused", async () => {
    await withFactoryWorld(
      async (w) => {
        const cash = await ledgerOf(w, "TILL", "Cash");
        const sales = await ledgerOf(w, "SALES", "Income");
        const id = await voucherOf(w, [
          [cash, "25", "0"],
          [sales, "0", "25"],
        ]);
        await asStoredEvidence(w, () =>
          w.q(
            "UPDATE vouchers SET source_module = 'Retail', posted_by_engine = true, voucher_number = 'RETAIL-SALE-77' WHERE id = $1",
            [id]
          )
        );
        const res = await remove(w, id);
        expect(res.status, JSON.stringify(res.body)).toBeGreaterThanOrEqual(400);
        expect((await liveVouchers(w)).map((row) => row.id)).toContain(id);
      },
      { companyType: "retail" }
    );
  });
});

describe("editing a Kwacha journal", () => {
  it("is refused while its original Kwacha amounts are not recorded", async () => {
    await erp(async (w) => {
      const cash = await ledgerOf(w, "TILL", "Cash");
      const cost = await ledgerOf(w, "COST", "Expense");
      const id = await asStoredEvidence(w, () =>
        voucherOf(
          w,
          [
            [cost, "5", "0"],
            [cash, "0", "5"],
          ],
          { currency: "ZMW", exchange_rate: "25" }
        )
      );
      const res = await routeAlone(w, registerVoucherJournalRoutes)
        .patch(`/api/vouchers/${id}/journal`)
        .send({
          voucherDate: "2026-06-15",
          currency: "ZMW",
          exchangeRate: "25",
          entries: [
            { accountType: "ledger", accountId: cost, type: "DR", amount: "250.00" },
            { accountType: "ledger", accountId: cash, type: "CR", amount: "250.00" },
          ],
        });
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.body.message).toContain("Original ZMW amounts/rate are unresolved");
      expect(await linesOf(w, id)).toEqual([
        [cost, "5.00", "0.00"],
        [cash, "0.00", "5.00"],
      ]);
    });
  });
});

describe("the retail inventory ledger", () => {
  it("shows no figures when they cannot be read", async () => {
    await withFactoryWorld(
      async (w) => {
        await w.q("UPDATE user_company_roles SET role = 'Owner' WHERE user_id = $1 AND company_id = $2", [
          w.userId,
          w.companyId,
        ]);
        const api = routeAlone(w, registerRetailLedgerRoutes, { currentRole: "Owner" });
        const base = "/api/retail/financial";
        for (const path of ["inventory-opening/preview?openingDate=2026-06-01", "inventory-reconciliation"]) {
          const read = () => api.get(`${base}/${path}`);
          const failed = await whileFailing(w, /retail_(stock|sack|product|inventory|location)|ledger_accounts/, read);
          expect(failed.status, path).toBeGreaterThanOrEqual(400);
          expect(Object.keys(failed.body)).toEqual(["message"]);
          expect((await read()).status, path).toBe(200);
        }
      },
      { companyType: "retail" }
    );
  });
});

describe("a sales import that failed", () => {
  it("may be sent again with the same request, and is then booked once", async () => {
    await erp(async (w) => {
      const insert = rowInserter(w.one);
      const cash = await ledgerOf(w, "TILL", "Cash");
      const item = await insert("stock_items", {
        company_id: w.companyId,
        code: `${w.tag}I`,
        name: "Bale",
        uom: "PCS",
      });
      await insert("inventory", {
        company_id: w.companyId,
        location_id: w.locationId,
        stock_item_id: item,
        quantity: "20",
        average_rate: "7",
        total_value: "140",
      });
      const send = () =>
        w.agent.post("/api/pos-import/import").send({
          clientRequestId: `${w.tag}-import`,
          locationId: w.locationId,
          saleDate: "2026-06-15",
          cashAccountId: cash,
          items: [{ rowNum: 2, barcode: `${w.tag}I`, stockItemId: item, quantity: 2, rate: 10, value: 20 }],
        });
      const failed = await whileFailing(w, /insert into "vouchers"/i, send);
      expect(failed.status, JSON.stringify(failed.body)).toBe(500);
      expect(await liveVouchers(w)).toEqual([]);
      const guard = () =>
        w.q(
          "SELECT state FROM voucher_path_request_guards WHERE company_id = $1 AND request_path LIKE '%pos-import%'",
          [w.companyId]
        );
      await expect.poll(guard).toEqual([]);
      const sent = await send();
      expect(sent.status, JSON.stringify(sent.body)).toBe(200);
      await expect.poll(guard).toEqual([{ state: "completed" }]);
      const booked = await liveVouchers(w);
      const again = await send();
      expect(again.body.replayed).toBe(true);
      expect(await liveVouchers(w)).toEqual(booked);
      expect(await w.q("SELECT quantity::float8 AS quantity FROM inventory WHERE stock_item_id = $1", [item])).toEqual([
        { quantity: 18 },
      ]);
    });
  });
});
