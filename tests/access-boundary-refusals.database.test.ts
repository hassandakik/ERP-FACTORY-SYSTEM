/**
 * The rules that stand in front of whole groups of routes: which till a POS
 * user may sell from, what Retail keeps read-only, which Factory page owns a
 * shared accounting call, and who may configure users and intercompany links.
 */
import { describe, expect, it } from "vitest";

import { ledger } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { call, expectReplies, MISSING_ID, ok, type Method } from "./helpers/routeReplies";

const today = new Date().toISOString().slice(0, 10);
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

const setAccess = (w: FactoryWorld, statement: string, value: unknown) =>
  w.q(statement, [value, w.userId, w.companyId]);

async function expectCode(w: FactoryWorld, method: Method, url: string, body: object, status: number, code: string) {
  const res = await call(w, method, url, body);
  expect([res.status, res.body.code], `${method} ${url} ${JSON.stringify(body)}: ${res.text}`).toEqual([status, code]);
}

describe("a POS user's till", () => {
  it("sells only from an assigned location with a working cash account", () =>
    withFactoryWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        const cash = await ledger(w, "1001", "Cash");
        const other = await insert("locations", { company_id: w.companyId, code: `${w.tag}B`, name: "Shop B" });
        await w.setRole("POS");
        const sale = (body: object) => ({ items: [], ...body });
        const post = (body: object, status: number, code: string, url = "/api/pos/sales") =>
          expectCode(w, "post", url, sale(body), status, code);

        await post({}, 400, "POS_LOCATION_REQUIRED");
        await post({ locationId: w.locationId }, 403, "POS_LOCATION_ACCESS_DENIED");
        await insert("user_locations", { user_id: w.userId, company_id: w.companyId, location_id: w.locationId });
        await post({ locationId: w.locationId }, 400, "POS_CASH_ACCOUNT_REQUIRED");
        await post({ locationId: w.locationId }, 400, "POS_LOCATION_CONFLICT", `/api/pos/sales?locationId=${other}`);

        const mapping = await insert("user_location_cash_accounts", {
          user_id: w.userId,
          company_id: w.companyId,
          location_id: other,
          cash_account_id: cash,
        });
        await post({ locationId: w.locationId }, 400, "POS_LOCATION_CASH_ACCOUNT_REQUIRED");
        await w.q(`UPDATE user_location_cash_accounts SET location_id = $1 WHERE id = $2`, [w.locationId, mapping]);
        await w.q(`UPDATE ledger_accounts SET active = false WHERE id = $1`, [cash]);
        await post({ locationId: w.locationId }, 400, "POS_CASH_ACCOUNT_INVALID");
        await w.q(`UPDATE ledger_accounts SET active = true WHERE id = $1`, [cash]);
        const accepted = await call(w, "post", "/api/pos/sales", sale({ locationId: w.locationId }));
        expect(accepted.status).toBe(400);
        expect(String(accepted.body.code)).not.toMatch(/^POS_(LOCATION|CASH)/);

        await setAccess(
          w,
          "UPDATE user_company_roles SET pos_view_only = $1 WHERE user_id = $2 AND company_id = $3",
          true
        );
        await post({ locationId: w.locationId }, 403, "POS_VIEW_ONLY_WRITE_DENIED");
        expect(await w.q(`SELECT id FROM vouchers WHERE company_id = $1`, [w.companyId])).toEqual([]);
      },
      { companyType: "erp" }
    ));

  it("changes a sale only inside the allowed days and never moves or re-dates it", () =>
    withFactoryWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        const other = await insert("locations", { company_id: w.companyId, code: `${w.tag}B`, name: "Shop B" });
        await insert("user_locations", { user_id: w.userId, company_id: w.companyId, location_id: w.locationId });
        let seq = 0;
        const sale = (values: object) =>
          insert("vouchers", {
            company_id: w.companyId,
            voucher_type: "Sales",
            voucher_number: `${w.tag}-${++seq}`,
            voucher_date: today,
            location_id: w.locationId,
            total_amount: "0",
            is_credit_sale: false,
            ...values,
          });
        const recent = await sale({});
        const body = { items: [], isCreditSale: false };
        const put = (id: number, values: object, status: number, code: string) =>
          expectCode(w, "put", `/api/vouchers/${id}/sales`, { ...body, ...values }, status, code);

        await w.setRole("POS");
        await put(recent, {}, 403, "POS_SALE_EDIT_DISABLED");
        await setAccess(
          w,
          "UPDATE user_company_roles SET daybook_edit_days = $1 WHERE user_id = $2 AND company_id = $3",
          3
        );
        await put(await sale({ voucher_date: daysAgo(10) }), {}, 403, "POS_SALE_EDIT_OUTSIDE_WINDOW");
        await put(await sale({ optional: true }), {}, 403, "POS_SALE_OPTIONAL");
        await put(await sale({ location_id: null }), {}, 404, "POS_SALE_NOT_FOUND");
        await put(await sale({ location_id: other }), {}, 403, "POS_LOCATION_ACCESS_DENIED");
        await put(MISSING_ID, {}, 404, "RESOURCE_NOT_FOUND");
        await put(recent, { locationId: other }, 403, "POS_SALE_LOCATION_CHANGE_DENIED");
        await put(recent, { voucherDate: daysAgo(1) }, 403, "POS_SALE_EDIT_DATE_LOCKED");
        await put(recent, { isCreditSale: true }, 403, "POS_SALE_EDIT_PAYMENT_LOCKED");
        await put(recent, { paymentAccountId: 1 }, 403, "POS_SALE_EDIT_PAYMENT_LOCKED");
        expect(await ok(w, "get", "/api/pos/daybook-edit-status")).toMatchObject({
          role: "POS",
          daybookEditDays: 3,
          posViewOnly: false,
        });
      },
      { companyType: "erp" }
    ));
});

describe("Retail system vouchers", () => {
  it("cannot be typed in, edited, relabelled or deleted by hand", () =>
    withFactoryWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        const cash = await ledger(w, "1001", "Cash");
        const voucher = (type: string, number: string, values: object = {}) =>
          insert("vouchers", {
            company_id: w.companyId,
            voucher_type: type,
            voucher_number: number,
            voucher_date: today,
            total_amount: "0",
            ...values,
          });
        const journal = await voucher("Journal", `${w.tag}-J`);
        const payment = await voucher("Payment", `${w.tag}-P`);
        await insert("voucher_entries", {
          voucher_id: journal,
          ledger_account_id: cash,
          debit_amount: "0",
          credit_amount: "5",
        });
        const entry = await insert("voucher_entries", {
          voucher_id: journal,
          ledger_account_id: cash,
          debit_amount: "5",
          credit_amount: "0",
        });
        const manual = "RETAIL_MANUAL_VOUCHER_TYPE_BLOCKED";
        const readOnly = "RETAIL_SYSTEM_VOUCHER_READ_ONLY";
        const refused: [Method, string, object, string][] = [
          ["post", "/api/vouchers", { voucherType: "Credit Note" }, manual],
          ["post", "/api/vouchers/with-entries", { voucher: { voucherType: "stock_transfer_order" } }, manual],
          ["post", "/api/vouchers/journal", {}, manual],
          ["post", "/api/stock-adjustments", {}, manual],
          ["put", `/api/vouchers/${journal}`, { voucherType: "Payment" }, readOnly],
          ["delete", `/api/vouchers/${journal}`, {}, readOnly],
          ["put", `/api/vouchers/${payment}`, { voucherType: "Journal" }, readOnly],
          ["post", "/api/vouchers/bulk-delete", { voucherIds: [journal, payment, "x"] }, readOnly],
          ["post", "/api/voucher-entries", { voucherId: journal }, readOnly],
          ["patch", `/api/voucher-entries/${entry}`, { debitAmount: "5" }, readOnly],
          ["post", "/api/voucher-entries/transfer-account", { entryIds: [entry] }, readOnly],
        ];
        for (const [method, url, body, code] of refused) await expectCode(w, method, url, body, 403, code);

        // Nothing of Retail's own is targeted, so the ordinary route answers.
        const ordinary: [Method, string, object][] = [
          ["post", "/api/vouchers/bulk-delete", {}],
          ["post", "/api/vouchers/bulk-delete", { voucherIds: ["x"] }],
          ["post", "/api/vouchers/bulk-delete", { voucherIds: [MISSING_ID] }],
          ["post", "/api/voucher-entries/transfer-account", {}],
          ["post", "/api/voucher-entries/transfer-account", { entryIds: ["x"] }],
          ["post", "/api/voucher-entries", {}],
        ];
        for (const [method, url, body] of ordinary) {
          const res = await call(w, method, url, body);
          expect(String(res.body.code), `${url} ${res.text}`).not.toMatch(/^RETAIL_/);
        }
        const rows = await w.q(
          `SELECT voucher_type, deleted_at FROM vouchers WHERE company_id = $1 AND id IN ($2, $3) ORDER BY id`,
          [w.companyId, journal, payment]
        );
        expect(rows).toEqual([
          { voucher_type: "Journal", deleted_at: null },
          { voucher_type: "Payment", deleted_at: null },
        ]);
      },
      { companyType: "retail" }
    ));
});

describe("shared accounting calls made from a Factory page", () => {
  it("need the page that owns them, and that page's tab", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const get = (url: string, headers: Record<string, string>) => w.agent.get(url).set(headers);
      const factory = (page = "") => ({ "X-App-Mode": "factory", ...(page ? { "X-Factory-Page": page } : {}) });
      const outcome = async (url: string, headers: Record<string, string>) => {
        const res = await get(url, headers);
        return [res.status, res.body.code];
      };
      const accounts = "/api/accounts/all";
      expect((await get(accounts, factory("/factory/accounts"))).status).toBe(200);
      expect(await outcome(accounts, factory())).toEqual([403, "FACTORY_PAGE_ACCESS_DENIED"]);
      expect(await outcome(accounts, factory("/no-such-page"))).toEqual([403, "FACTORY_PAGE_ACCESS_DENIED"]);
      expect(await outcome(accounts, factory("/factory/bales"))).toEqual([403, "FACTORY_PAGE_ACCESS_DENIED"]);

      await w.setRole("Accountant");
      const profile = await insert("factory_user_profiles", {
        company_id: w.companyId,
        user_id: w.userId,
        display_name: "Clerk",
        has_erp_access: false,
        has_factory_access: true,
      });
      for (const page of ["factory/accounts", "factory/vouchers"])
        await insert("factory_user_page_access", { company_id: w.companyId, user_id: w.userId, page_key: page });
      expect((await get(accounts, {})).status).toBe(200);
      expect((await get(accounts, factory("/factory/accounts"))).status).toBe(200);
      const hide = (tabs: string[]) =>
        w.q(`UPDATE factory_user_profiles SET hidden_cost_fields = $1 WHERE id = $2`, [tabs, profile]);
      await hide(["hide_tab_accounts_view"]);
      expect(await outcome(accounts, factory("/factory/accounts"))).toEqual([403, "FACTORY_TAB_ACCESS_DENIED"]);
      expect((await get(accounts, {})).status).toBe(200);
      await w.q(`UPDATE factory_user_profiles SET has_factory_access = false WHERE id = $1`, [profile]);
      expect(await outcome(accounts, factory("/factory/accounts"))).toEqual([403, "FACTORY_ACCESS_DISABLED"]);
      expect(await outcome("/api/factory/containers", {})).toEqual([403, "FACTORY_ACCESS_DISABLED"]);
    }));
});

describe("intercompany links", () => {
  it("are set up only by an Admin of both companies, with each company's own accounts", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const company = async (suffix: string, role: string) => {
        const id = await insert("companies", { code: `${w.tag}${suffix}`, name: `Co ${suffix}`, base_currency: "USD" });
        await insert("user_company_roles", { user_id: w.userId, company_id: id, role });
        const account = await insert("ledger_accounts", {
          company_id: id,
          code: `${w.tag}${suffix}`,
          name: `Due ${suffix}`,
          account_type: "Asset",
        });
        return { id, account };
      };
      const own = { id: w.companyId, account: await ledger(w, "1900", "Asset") };
      const mine = await company("M", "Admin");
      const foreign = await company("F", "Manager");
      type Side = typeof mine;
      const body = (source: Side, dest: Side, accounts = [source.account, dest.account]) => ({
        sourceCompanyId: source.id,
        destCompanyId: dest.id,
        sourceLedgerAccountId: accounts[0],
        destLedgerAccountId: accounts[1],
      });
      const links = "/api/intercompany-links";
      await expectReplies(w, [
        ["post", links, body(own, foreign), 403, "Access denied"],
        ["post", links, body(own, own), 403, "Access denied"],
        ["post", links, body(own, mine, [own.account, foreign.account]), 400, "Invalid intercompany accounts"],
        ["get", `/api/companies/${foreign.id}/member-ids`, null, 404, "Company not found"],
      ]);
      const created = await call(w, "post", links, body(own, mine));
      expect([200, 201]).toContain(created.status);
      const hidden = await insert("intercompany_account_links", {
        source_company_id: mine.id,
        dest_company_id: foreign.id,
        source_ledger_account_id: mine.account,
        dest_ledger_account_id: foreign.account,
      });
      const listed: { id: number }[] = await ok(w, "get", links);
      expect(listed.map((row) => row.id)).toEqual([created.body.id]);

      const url = `${links}/${created.body.id}`;
      await expectReplies(w, [
        ["put", `${links}/${hidden}`, { label: "x" }, 404, "Intercompany configuration not found"],
        ["delete", `${links}/${hidden}`, null, 404, "Intercompany configuration not found"],
        ["put", url, { sourceCompanyId: 0 }, 400, "must be a positive integer"],
        ["put", url, { destLedgerAccountId: -4 }, 400, "Invalid ledger account ID"],
        ["put", url, { destCompanyId: foreign.id }, 404, "Intercompany configuration not found"],
        ["put", url, { destLedgerAccountId: foreign.account }, 400, "Invalid intercompany accounts"],
        ["put", url, { label: "Monthly charges" }, 200],
      ]);
      expect(await w.q(`SELECT label FROM intercompany_account_links WHERE id = $1`, [created.body.id])).toEqual([
        { label: "Monthly charges" },
      ]);
    }));
});

describe("users, sessions and deleted items", () => {
  it("stay inside the admin's own company", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const [outsider] = await w.q<{ id: string }>(
        `INSERT INTO users (username, password) VALUES ($1, 'x') RETURNING id`,
        [`${w.tag.toLowerCase()}_out`]
      );
      const foreign = await insert("companies", { code: `${w.tag}F`, name: "Foreign", base_currency: "USD" });
      const role = await insert("user_company_roles", { user_id: outsider.id, company_id: foreign, role: "Admin" });
      const session = (sid: string, sess: object) =>
        w.q(`INSERT INTO session (sid, sess, expire) VALUES ($1, $2, now() + interval '1 day')`, [sid, sess]);
      await session(`${w.tag}-out`, { userId: outsider.id });
      await session(`${w.tag}-own`, { userId: w.userId });
      const supplier = await insert("suppliers", {
        company_id: foreign,
        legal_name: `${w.tag} S`,
        code: `${w.tag}S`,
        email: "s@example.test",
        deleted_at: new Date(),
      });
      await expectReplies(w, [
        ["get", `/api/users/${outsider.id}/company-roles`, null, 404, "User not found"],
        ["post", "/api/user-company-roles", { userId: outsider.id, companyId: foreign, role: "POS" }, 403],
        ["post", "/api/user-company-roles", { userId: w.userId, companyId: w.companyId, role: "Developer" }, 403],
        ["patch", `/api/user-company-roles/${role}`, { role: "POS" }, 404, "Role not found"],
        ["delete", `/api/sessions/${w.tag}-out`, null, 404, "Session not found"],
        ["delete", `/api/sessions/${w.tag}-own`, null, 200],
        ["post", `/api/deleted-items/supplier/${supplier}/restore`, {}, 404, "Item not found"],
        ["put", `/api/users/${w.userId}/locations/${foreign}`, { locationIds: [] }, 404],
      ]);
      const sessions: { userId: string }[] = await ok(w, "get", "/api/sessions");
      expect(sessions.map((row) => row.userId)).not.toContain(outsider.id);
      expect(await w.q(`SELECT sid FROM session WHERE sid LIKE $1`, [`${w.tag}-%`])).toEqual([{ sid: `${w.tag}-out` }]);
      expect(await w.q(`SELECT role FROM user_company_roles WHERE id = $1`, [role])).toEqual([{ role: "Admin" }]);
    }));
});
