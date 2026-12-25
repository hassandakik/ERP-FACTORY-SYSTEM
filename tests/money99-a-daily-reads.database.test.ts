/** Daily money screens: which vouchers a filter shows, what a carrier is still owed, who may still edit a POS sale. */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { vouchers } from "@shared/schema";
import { eq } from "drizzle-orm";
import { getGlobalDaybookFeed } from "../server/routes/global/globalDaybookFeed";
import { registerLedgerAccountDeleteRoutes } from "../server/routes/ledger/delete";
import { registerRentalPaymentLogRoutes } from "../server/routes/rental/registerRentalPaymentLogRoutes";
import { validateLockedPosDaybookEdit } from "../server/services/pos/edit/posDaybookEditGuard";
import type { UpdatePosSaleParams } from "../server/services/pos/edit/posEditSaleTypes";
import { rowInserter } from "./helpers/insertRow";
import { routeAlone, whileFailing } from "./helpers/money99aRoute";
import { asStoredEvidence, ledgerOf, voucherOf, type Row } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

it("the journal of all companies shows exactly the chosen voucher type", async () => {
  await withFactoryWorld(async (w) => {
    const cash = await ledgerOf(w, "TILL", "Cash");
    const cost = await ledgerOf(w, "COST", "Expense");
    const make = (type: string) =>
      voucherOf(
        w,
        [
          [cost, "5", "0"],
          [cash, "0", "5"],
        ],
        { voucher_type: type, voucher_number: `${w.tag}-${type}` }
      );
    for (const type of ["Payment", "Journal", "Stock Transfer"]) await make(type);
    const shown = async (voucherType: string) => {
      const feed = await getGlobalDaybookFeed({
        targetCompanyIds: [w.companyId],
        optional: "all",
        page: 1,
        limit: 50,
        voucherType,
      });
      return Reflect.get(feed, "entries") ?? feed;
    };
    for (const [filter, type] of [
      ["Payment", "Payment"],
      ["StockTransfer", "Stock Transfer"],
      ["Stock Transfer", "Stock Transfer"],
    ]) {
      const text = JSON.stringify(await shown(filter));
      expect(["Payment", "Journal", "Stock Transfer"].filter((t) => text.includes(`${w.tag}-${t}`))).toEqual([type]);
    }
  });
});

it("a carrier's statement shows the container's plate, when the bill falls due and what is part paid", async () => {
  await withFactoryWorld(
    async (w) => {
      const insert = rowInserter(w.one);
      const carrier = await ledgerOf(w, "CARRIER", "Liability");
      const cost = await ledgerOf(w, "COST", "Expense");
      const cash = await ledgerOf(w, "TILL", "Cash");
      const supplier = await insert("suppliers", {
        company_id: w.companyId,
        code: `${w.tag}S`,
        legal_name: "Supplier",
        email: `${w.tag}@x.test`,
      });
      await insert("containers", {
        company_id: w.companyId,
        supplier_id: supplier,
        container_number: "HASU5142160",
        import_date: "2026-06-01",
        number_plate: "AB 123",
        offload_date: "2026-06-10",
      });
      await insert("transporter_payment_settings", {
        company_id: w.companyId,
        ledger_account_id: carrier,
        payment_terms_days: 15,
      });
      const bill = (narration: string) =>
        voucherOf(w, [
          [cost, "100", "0"],
          [carrier, "0", "100", { narration }],
        ]);
      await bill("Truck HASU5142160");
      await bill("Truck MSKU0000001");
      await voucherOf(
        w,
        [
          [carrier, "130", "0"],
          [cash, "0", "130"],
        ],
        { voucher_type: "Payment", voucher_date: "2026-06-20" }
      );
      const res = await w.agent.get(`/api/transporter-statement/${carrier}/statement`);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const rows: Row[] = res.body.rows ?? res.body.entries;
      expect(rows.filter((row) => Number(row.credit) > 0)).toMatchObject([
        { numberPlate: "AB 123", offloadDate: "2026-06-10", dateToBePaid: "2026-06-25", status: "paid" },
        { numberPlate: null, offloadDate: null, dateToBePaid: null, status: "partial", paidAmount: "30.00" },
      ]);
    },
    { companyType: "erp" }
  );
});

it("a cashier may correct a sale only with a live role, at an assigned shop, inside the window and on its own date", async () => {
  await withFactoryWorld(
    async (w) => {
      const cashier = await w.agentFor("POS");
      expect((await cashier.get("/api/auth/me")).status).toBeLessThan(500);
      const [{ user }] = await w.q<{ user: string }>(
        `SELECT user_id AS "user" FROM user_company_roles WHERE company_id = $1 AND role = 'POS'`,
        [w.companyId]
      );
      const cash = await ledgerOf(w, "TILL", "Cash");
      const sales = await ledgerOf(w, "SALES", "Income");
      const id = await voucherOf(
        w,
        [
          [cash, "5", "0"],
          [sales, "0", "5"],
        ],
        { voucher_type: "Sales", location_id: w.locationId, voucher_date: new Date().toISOString().slice(0, 10) }
      );
      const body = {
        description: undefined,
        items: [],
        paymentAccountType: undefined,
        paymentAccountId: undefined,
        isCreditSale: undefined,
        voucherDate: undefined,
        locationId: undefined,
      };
      const check = async (over: Partial<UpdatePosSaleParams["body"]> = {}) =>
        (
          await db.transaction(async (tx) => {
            const [voucher] = await tx.select().from(vouchers).where(eq(vouchers.id, id));
            return validateLockedPosDaybookEdit(tx, voucher, {
              voucherId: id,
              currentCompanyId: w.companyId,
              userId: user,
              username: "cashier",
              userRole: "POS",
              canSellNegativeStock: false,
              posDaybookEditAuthorization: { editDays: 5, businessDate: "2026-06-15" },
              body: { ...body, ...over },
            });
          })
        )?.body.code;
      const role = (viewOnly: boolean, days: number) =>
        w.q(
          `UPDATE user_company_roles SET pos_view_only = $3, daybook_edit_days = $4
            WHERE company_id = $1 AND user_id = $2`,
          [w.companyId, user, viewOnly, days]
        );
      await role(true, 5);
      expect(await check()).toBe("POS_SALE_EDIT_ROLE_REVOKED");
      await role(false, 5);
      await w.q("DELETE FROM user_locations WHERE company_id = $1 AND user_id = $2", [w.companyId, user]);
      await w.q("UPDATE user_company_roles SET assigned_location_id = NULL WHERE company_id = $1 AND user_id = $2", [
        w.companyId,
        user,
      ]);
      expect(await check()).toBe("POS_SALE_EDIT_LOCATION_REVOKED");
      await w.q("UPDATE user_company_roles SET assigned_location_id = $3 WHERE company_id = $1 AND user_id = $2", [
        w.companyId,
        user,
        w.locationId,
      ]);
      expect(await check()).toBeUndefined();
      expect(await check({ voucherDate: "2026-06-01" })).toBe("POS_SALE_EDIT_DATE_LOCKED");
      await w.q("UPDATE vouchers SET optional = true WHERE id = $1", [id]);
      expect(await check()).toBe("POS_SALE_OPTIONAL");
      await role(false, 0);
      expect(await check()).toBe("POS_SALE_EDIT_WINDOW_DENIED");
    },
    { companyType: "retail" }
  );
});

describe("the daybook's cost center filter", () => {
  it("needs a person who may see cost centers and a real cost center number", async () => {
    await withFactoryWorld(
      async (w) => {
        const page = (costCenter: string, agent = w.agent) =>
          agent.get(`/api/daybook?startDate=2026-06-01&endDate=2026-06-30&costCenterId=${costCenter}`);
        expect((await page("x")).body).toEqual({ message: "Invalid cost center filter" });
        expect((await page("1")).status).toBe(200);
        const denied = await page("1", await w.agentFor("Normal User"));
        expect(denied.status).toBe(403);
      },
      { companyType: "erp" }
    );
  });
});

describe("deleting ledger accounts", () => {
  it("is refused for another company's account, and a failed delete keeps the account", async () => {
    await withFactoryWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        const other = await insert("companies", { code: `${w.tag}O`, name: `${w.tag} other` });
        const foreign = await ledgerOf(w, "FOREIGN", "Expense", { company_id: other });
        const own = await ledgerOf(w, "OLD", "Expense");
        const api = routeAlone(w, registerLedgerAccountDeleteRoutes);
        expect((await api.delete(`/api/ledger-accounts/${foreign}`)).status).toBe(403);
        const update = /^update "ledger_accounts"/;
        const failed = await whileFailing(w, update, () => api.delete(`/api/ledger-accounts/${own}`));
        expect(failed.status).toBe(400);
        const bulk = await whileFailing(w, update, () =>
          api.post("/api/ledger-accounts/bulk-delete").send({ accountIds: [own] })
        );
        expect(bulk.status).toBe(500);
        expect(
          await w.q("SELECT id FROM ledger_accounts WHERE id = ANY($1) AND deleted_at IS NULL", [[own, foreign]])
        ).toHaveLength(2);
      },
      { companyType: "erp" }
    );
  });
});

describe("the rent summary of the properties company", () => {
  it("answers only for the verified properties company", async () => {
    await withFactoryWorld(
      async (w: FactoryWorld) => {
        await asStoredEvidence(w, () =>
          w.q(
            `INSERT INTO companies (id, code, name, company_type, base_currency) VALUES (13, $1::varchar, $1::text, 'properties', 'USD')
             ON CONFLICT (id) DO NOTHING`,
            [`${w.tag}13`]
          )
        );
        const summary = () =>
          routeAlone(
            w,
            (app) => registerRentalPaymentLogRoutes({ tag: "Properties" }, app, "PROPERTIES", "/api/rent"),
            { currentCompanyId: 13 }
          ).get("/api/rent/payments?view=warehouse-balance-summary");
        expect((await summary()).status).toBe(404);
        await w.q("UPDATE companies SET code = 'HP' WHERE id = 13");
        const res = await summary();
        expect(res.status, JSON.stringify(res.body)).toBe(200);
        expect(res.headers["cache-control"]).toBe("no-store");
      },
      { companyType: "properties" }
    );
  });
});
