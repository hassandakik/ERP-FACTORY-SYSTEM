/** ERP reads and saves that are refused with the reason: nothing is stored, and nothing wrong is shown. */
import { describe, expect, it } from "vitest";

import { loadStockItemMonthOpening } from "../server/routes/stock-summary/loadStockItemMonthOpening";
import { rowInserter } from "./helpers/insertRow";
import { asStoredEvidence, ledgerOf, linesOf, voucherOf } from "./helpers/money99aVoucher";
import { whileChanging } from "./helpers/money99aRoute";
import { stockRows } from "./helpers/money99bStock";
import { repliedBy } from "./helpers/money99dReply";
import { expectReplies, MISSING_ID, ok } from "./helpers/routeReplies";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const DAY = "2026-05-04";
const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });
const IMMUTABLE = "Closed-period POS corrections are immutable. Use the linked sale correction workflow.";

describe("a correction of a closed point-of-sale month", () => {
  it("keeps its lines, its goods and its state", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const cash = await ledgerOf(w, "TILL", "Cash");
      const sales = await ledgerOf(w, "SALES", "Income");
      const closed = { source_module: "ERP_POS_CORRECTION" };
      const journal = await voucherOf(
        w,
        [
          [cash, "10", "0"],
          [sales, "0", "10"],
        ],
        closed
      );
      const mixed = await s.voucher("Mixed", closed);
      const before = await linesOf(w, journal);
      await expectReplies(w, [
        [
          "post",
          "/api/voucher-entries",
          { voucherId: journal, ledgerAccountId: cash, debitAmount: "1" },
          403,
          IMMUTABLE,
        ],
        ["patch", `/api/vouchers/${journal}/optional`, { optional: true }, 403, IMMUTABLE],
        [
          "patch",
          `/api/vouchers/${mixed}/adjustment`,
          { locationId: w.locationId, items: [{ stockItemId: 1, quantity: 1, rate: 1 }] },
          403,
          IMMUTABLE,
        ],
      ]);
      expect(await linesOf(w, journal)).toEqual(before);
    }));
});

describe("a ledger request", () => {
  it("moves only lines that belong to a ledger account", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const cash = await ledgerOf(w, "TILL", "Cash");
      const supplier = await s.supplier();
      const id = await voucherOf(w, [
        [cash, "10", "0"],
        [cash, "0", "10", { ledger_account_id: null, supplier_id: supplier }],
      ]);
      const [line] = await w.q<{ id: number }>(
        "SELECT id FROM voucher_entries WHERE voucher_id = $1 AND supplier_id IS NOT NULL",
        [id]
      );
      await expectReplies(w, [
        [
          "post",
          "/api/voucher-entries/transfer-account",
          { entryIds: [line.id], toAccountId: cash },
          400,
          "Only ledger account entries can be moved",
        ],
      ]);
      expect(await linesOf(w, id)).toEqual([
        [cash, "10.00", "0.00"],
        [null, "0.00", "10.00"],
      ]);
    }));

  it("without a real account, date or column is refused", () =>
    erp(async (w) => {
      const owner = await w.agentFor("Owner");
      await expectReplies({ agent: owner }, [
        ["post", "/api/ledger-accounts/zero-balances", { accountIds: ["x", -1] }, 400, "No valid accounts found"],
      ]);
      await expectReplies({ agent: await w.agentFor("Developer") }, [
        ["get", "/api/accounting/erp-inventory/audit?asOfDate=May", null, 400, "asOfDate must use YYYY-MM-DD"],
        ["get", "/api/accounting/erp-inventory/readiness?effectiveFrom=May", null, 400, "effectiveFrom must use"],
      ]);
      await expectReplies(w, [
        ["get", "/api/daybook?headerField=nothing", null, 400, "Invalid Daybook column value request"],
        ["get", "/api/daybook?profile=offline-pages&pageSize=7", null, 400, "Unsupported offline Daybook page scope"],
        ["get", `/api/daybook?chunk=1&cursor=x&limit=10`, null, 400],
      ]);
    }));
});

describe("a stock report", () => {
  it("asks for a location, an item and a range that exist", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const item = await s.item("Bale");
      await expectReplies(w, [
        [
          "get",
          "/api/pos/price-list?locationId=all&fromDate=2026-05-04&toDate=2026-05-01",
          null,
          400,
          "Invalid sales date range",
        ],
        ["get", "/api/git/containers/0", null, 400, "Invalid container ID"],
        ["get", `/api/locations/${MISSING_ID}/stock-items/${item}/monthly`, null, 404],
      ]);
      const alone = await repliedBy(async (req, res) => void (await loadStockItemMonthOpening(req, res)));
      expect(alone).toMatchObject({ status: 400, body: { message: "No company selected" } });
    }));

  it("reports a negative stock rate as an error", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const item = await s.item("Bale");
      await s.hold(w.locationId, item, "2", "-5", "-10");
      const report = await ok(w, "get", "/api/inventory/reconcile");
      expect(report.issues).toContainEqual(
        expect.objectContaining({ type: "negative_rate", severity: "error", stockItemId: item })
      );
    }));

  it("names the shops that are closed or gone", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const item = await s.item("Bale");
      const closed = await s.place("Old shop");
      await w.q("UPDATE locations SET active = false WHERE id = $1", [closed]);
      await s.hold(closed, item, "2", "5", "10");
      await asStoredEvidence(w, () => s.hold(MISSING_ID, item, "1", "5", "5"));
      const shown = await ok(w, "get", `/api/debug/inventory/${item}`);
      const text = JSON.stringify(shown.inventoryRecords);
      expect(text).toContain("[INACTIVE] Old shop");
      expect(text).toContain(`[DELETED] Location ${MISSING_ID}`);
    }));
});

describe("a container request", () => {
  it("fills the loaded list only from order lines that have a code", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const container = await s.container();
      const order = await s.insert("purchase_orders", {
        company_id: w.companyId,
        po_number: `${w.tag}PO`,
        container_id: container,
        supplier_id: await s.supplier(),
        currency: "USD",
      });
      const line = { po_id: order, item_name: "Bale", quantity: 1, rate: 5, line_total: 5 };
      const nameless = await s.item("No code", { code: " " });
      await s.insert("po_line_items", { ...line, stock_item_id: nameless });
      const url = `/api/containers/${container}/auto-populate-loaded-items`;
      await expectReplies(w, [["post", url, {}, 400, /All 1 PO items are missing barcodes/]]);
      const count = () => ok(w, "get", `/api/containers/${container}/loaded-items`);
      expect(await count()).toEqual([]);

      const coded = await s.item("Shirts");
      const [{ code }] = await w.q<{ code: string }>("SELECT code FROM stock_items WHERE id = $1", [coded]);
      await s.insert("supplier_container_loaded_items", { container_id: container, barcode: code, qty: 1 });
      expect(await count()).toEqual([expect.objectContaining({ barcode: code, itemName: "Shirts" })]);
    }));

  it("answers that a container deleted meanwhile is gone", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const container = await s.container();
      const res = await whileChanging(
        w,
        /^update "containers"/,
        ["DELETE FROM containers WHERE id = $1", [container]],
        () => w.agent.patch(`/api/containers/${container}/tracking`).send({ trackingLocation: "Port" })
      );
      expect([res.status, res.body.message]).toEqual([404, "Container not found"]);
    }));
});

describe("a transfer between companies", () => {
  it("takes only an account of the company it is drawn from and one of the company it goes to", () =>
    erp(async (w) => {
      const insert = rowInserter(w.one);
      const code = `${w.tag}B`;
      const other = await insert("companies", { code, name: code, company_type: "erp", base_currency: "USD" });
      await w.q("INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Admin')", [
        w.userId,
        other,
      ]);
      const mine = await ledgerOf(w, "TILL", "Cash");
      const theirs = await insert("ledger_accounts", { company_id: other, code, name: "Till", account_type: "Cash" });
      const body = {
        transferType: "Cash",
        fromCompanyId: w.companyId,
        toCompanyId: other,
        transferDate: DAY,
        amount: "10",
        clientRequestId: `${w.tag}-move`,
      };
      const url = "/api/inter-company-transfers";
      await expectReplies(w, [
        ["post", url, { ...body, fromLedgerAccountId: theirs, toLedgerAccountId: theirs }, 404, /^From ledger account/],
        ["post", url, { ...body, fromLedgerAccountId: mine, toLedgerAccountId: mine }, 404, /^To ledger account/],
      ]);
      expect(await w.q("SELECT id FROM vouchers WHERE company_id = ANY($1)", [[w.companyId, other]])).toEqual([]);
    }));
});

describe("merged and archived stock", () => {
  it("is not unmerged twice, and a deleted archive is gone for good", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const kept = await s.item("Kept");
      const active = await s.item("Active");
      const log = await s.insert("stock_item_merge_logs", {
        company_id: w.companyId,
        kept_item_id: kept,
        merged_item_id: active,
        kept_item_code: "K",
        merged_item_code: "A",
        kept_item_name: "Kept",
        merged_item_name: "Active",
        merged_by_user_id: w.userId,
      });
      await expectReplies(w, [
        ["post", `/api/stock-items/merge-logs/${log}/unmerge`, {}, 400, /does not appear to be merged/],
      ]);
      const group = await s.insert("stock_groups", { company_id: w.companyId, code: `${w.tag}G`, name: "Shirts" });
      const archive = await s.insert("stock_group_location_archives", {
        company_id: w.companyId,
        stock_group_id: group,
        stock_group_name: "Shirts",
        location_id: w.locationId,
        location_name: "Yard",
        archived_by: w.userId,
      });
      await ok(w, "delete", `/api/stock-group-archives/${archive}?permanent=true`);
      expect(await w.q("SELECT id FROM stock_group_location_archives WHERE id = $1", [archive])).toEqual([]);
    }));
});
