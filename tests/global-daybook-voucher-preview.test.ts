/**
 * The All Daybook voucher preview (GET /api/global/transactions/:id/detail?daybook=1)
 * against PostgreSQL in one rolled-back transaction per test, with real auth,
 * sessions, storage and the balance engine. The voucher belongs to a second
 * company: its canonical entries and posted book balances are read in that
 * owner company's scope, while the session stays in the active company. Full
 * details need a privileged, active owner-company role with accounting access
 * and visible Daybook amounts; an owner mismatch never exposes the voucher.
 */
import type { Request, Response } from "express";
import { describe, expect, it } from "vitest";

import { sendGlobalDaybookVoucherPreview } from "../server/routes/global-transaction/globalDaybookVoucherPreview";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function ownerWorld(w: FactoryWorld, role: string | null = "Admin") {
  const owner = await w.one(
    `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'USD') RETURNING id`,
    [`${w.tag}O`]
  );
  if (role) {
    await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, $3)`, [
      w.userId,
      owner,
      role,
    ]);
  }
  const account = (name: string, type: string) =>
    w.one(
      `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, opening_balance_side)
       VALUES ($1, $2, $3, $4, 200, 'Dr') RETURNING id`,
      [owner, `${w.tag}${name}`, name, type]
    );
  const rent = await account("RENT", "Expense");
  const cash = await account("CASH", "Cash");
  const voucherId = await w.one(
    `INSERT INTO vouchers (company_id, voucher_type, voucher_number, voucher_date, total_amount)
     VALUES ($1, 'Journal', $2, '2026-02-01', 300) RETURNING id`,
    [owner, `${w.tag}JV`]
  );
  const entry = (account: number, debit: number, credit: number) =>
    w.one(
      `INSERT INTO voucher_entries (company_id, voucher_id, ledger_account_id, debit_amount, credit_amount)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [owner, voucherId, account, debit, credit]
    );
  const rentEntry = await entry(rent, 300, 0);
  const cashEntry = await entry(cash, 0, 300);
  return { owner, voucherId, rentEntry, cashEntry };
}

const preview = (w: FactoryWorld, voucherId: number) =>
  w.agent.get(`/api/global/transactions/${voucherId}/detail?daybook=1`);

/** Call the preview directly (real modules) with an owner company the route would not pass. */
async function previewAs(w: FactoryWorld, voucherId: number, ownerId: number) {
  const session = { userId: w.userId, currentCompanyId: w.companyId };
  const req = { session, originalUrl: "/api/global/transactions", path: "/api/global/transactions" };
  const sent: unknown[] = [];
  const res = { setHeader: () => undefined, json: (body: unknown) => sent.push(body) };
  const error = await sendGlobalDaybookVoucherPreview(
    req as unknown as Request,
    res as unknown as Response,
    voucherId,
    ownerId,
    w.userId
  ).then(
    () => null,
    (e: { status?: number }) => e
  );
  return { status: error?.status, sent };
}

describe("authorized global Daybook preview", () => {
  it("reads the canonical voucher and book balances in the owner scope without changing the session", () =>
    withFactoryWorld(async (w) => {
      const { owner, voucherId, rentEntry, cashEntry } = await ownerWorld(w);
      const res = await preview(w, voucherId);
      expect(res.status).toBe(200);
      expect(res.headers["cache-control"]).toBe("private, no-store");
      expect(res.body.voucher).toMatchObject({ id: voucherId, companyId: owner, voucherNumber: `${w.tag}JV` });
      expect(res.body.entries.map((e: { id: number }) => e.id).sort()).toEqual([rentEntry, cashEntry].sort());
      // Opening 200 Dr each: rent 200 + 300 = 500; cash 200 − 300 = −100.
      expect(res.body.cashAccountBalance).toBe("500.00");
      expect(res.body.entryBalances).toEqual({ [rentEntry]: "500.00", [cashEntry]: "-100.00" });
      const me = await w.agent.get("/api/auth/me");
      expect(me.body.currentCompanyId).toBe(w.companyId);
    }));

  it("includes the JNAH owner's return lines only in its authorized note preview", () =>
    withFactoryWorld(async (w) => {
      const { owner, voucherId } = await ownerWorld(w);
      await w.q("UPDATE vouchers SET voucher_type = 'Credit Note' WHERE id = $1", [voucherId]);
      const stock = await w.one(
        "INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, 'SH', 'Shirts', 'PCS') RETURNING id",
        [owner]
      );
      const location = await w.one(
        "INSERT INTO locations (company_id, code, name) VALUES ($1, 'S', 'Store') RETURNING id",
        [owner]
      );
      const id = await w.one(
        `INSERT INTO credit_note_items (voucher_id, stock_item_id, location_id, quantity, rate, total_value)
         VALUES ($1, $2, $3, 2, 150, 300) RETURNING id`,
        [voucherId, stock, location]
      );
      const before = await preview(w, voucherId);
      expect(before.status).toBe(200);
      expect(before.body.noteItems).toBeUndefined();
      await w.q("UPDATE companies SET code = 'JNAH' WHERE id = $1", [owner]);
      const res = await preview(w, voucherId);
      expect(res.status).toBe(200);
      expect(res.body.noteItems).toEqual([
        {
          id,
          stockItemId: stock,
          stockItemName: "Shirts",
          stockItemCode: "SH",
          quantity: "2.000",
          uom: "PCS",
          locationName: "Store",
        },
      ]);
      expect(res.body.entries).toHaveLength(2);
    }));

  it("rejects a company the user is not assigned to", () =>
    withFactoryWorld(async (w) => {
      const { owner, voucherId } = await ownerWorld(w, null);
      // Over HTTP the voucher header is not even visible outside the user's companies.
      const res = await preview(w, voucherId);
      expect(res.status).toBe(404);
      expect(res.body.voucher).toBeUndefined();
      // The preview itself refuses the unassigned owner before reading the voucher.
      expect(await previewAs(w, voucherId, owner)).toEqual({ status: 403, sent: [] });
    }));

  it.each(["POS", "View Only", "Normal User"])(
    "does not load full ledger details for a %s owner-company role",
    (role) =>
      withFactoryWorld(async (w) => {
        const { voucherId } = await ownerWorld(w, role);
        const res = await preview(w, voucherId);
        expect(res.status).toBe(403);
        expect(res.body.entries).toBeUndefined();
      })
  );

  it("honors an Owner's accounting denial", () =>
    withFactoryWorld(async (w) => {
      const { owner, voucherId } = await ownerWorld(w, "Owner");
      await w.q(
        `INSERT INTO role_feature_permissions (company_id, role, feature_key, enabled) VALUES ($1, 'Owner', 'mod_accounting', false)`,
        [owner]
      );
      const res = await preview(w, voucherId);
      expect(res.status).toBe(403);
      expect(res.body.entries).toBeUndefined();
    }));

  it("honors hidden amounts", () =>
    withFactoryWorld(async (w) => {
      const { voucherId } = await ownerWorld(w);
      await w.q(`UPDATE users SET hidden_erp_cost_fields = ARRAY['daybook_amounts'] WHERE id = $1`, [w.userId]);
      const res = await preview(w, voucherId);
      expect(res.status).toBe(403);
      expect(res.body.entries).toBeUndefined();
    }));

  it("does not expose a voucher after an ownership mismatch", () =>
    withFactoryWorld(async (w) => {
      const { voucherId } = await ownerWorld(w);
      // The route derives the owner from the voucher; a caller passing another
      // company (here the active one, where the user is Admin) gets a 404.
      expect(await previewAs(w, voucherId, w.companyId)).toEqual({ status: 404, sent: [] });
    }));
});
