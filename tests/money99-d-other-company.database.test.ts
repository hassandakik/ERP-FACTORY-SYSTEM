/** A record of another company is never read, edited or deleted, whichever route is asked. */
import { describe, expect, it } from "vitest";

import { requireAuth } from "../server/auth";
import { registerContainerNumberRoutes } from "../server/routes/containers/accounting/number";
import { registerContainerCrudRoutes } from "../server/routes/containers/containerCrudRoutes";
import { registerContainerDocumentsRoutes } from "../server/routes/containers/containerDocumentsRoutes";
import { registerContainerLoadedItemCrudRoutes } from "../server/routes/container-loaded-items/crud";
import { registerOffloadDetailRoutes } from "../server/routes/debug/registerOffloadDetailRoutes";
import { registerStockAdjustmentWasteRoutes } from "../server/routes/fiscal-transfers/stockAdjustmentWasteRoutes";
import { registerLedgerAccountReadRoutes } from "../server/routes/ledger/reads";
import { registerLedgerAccountUpdateRoutes } from "../server/routes/ledger/registerLedgerAccountUpdateRoutes";
import { registerStockItemDetailRoutes } from "../server/routes/stock/groups-items/item-detail";
import { registerStockItemWriteRoutes } from "../server/routes/stock/transfer-adj/item-write";
import { registerVoucherEntryByAccountRoutes } from "../server/routes/voucher-entries/by-account";
import { registerCentralStockTransferDeleteRoutes } from "../server/routes/vouchers/centralStockTransferDeleteRoute";
import { registerExactStockAdjustmentLifecycleRoutes } from "../server/routes/vouchers/exactStockAdjustmentLifecycleRoute";
import { registerExactStockTransferEditRoute } from "../server/routes/vouchers/exactStockTransferEditRoute";
import { registerGoldenCoastPosSettlementDeleteRoute } from "../server/routes/vouchers/goldenCoastPosSettlementDeleteRoute";
import { registerVoucherPurchaseEditRoutes } from "../server/routes/vouchers/registerVoucherPurchaseEditRoutes";
import { registerVoucherOptionalUpdateRoutes } from "../server/routes/vouchers/sales-update/optional";
import { updateActiveJournal } from "../server/routes/vouchers/updateActiveJournal";
import { registerVoucherPurchaseUpdateRoutes } from "../server/routes/vouchers/voucherPurchaseUpdateRoutes";
import { registerVoucherQueryRoutes } from "../server/routes/vouchers/voucherQueryRoutes";
import { rowInserter } from "./helpers/insertRow";
import { repliesAlone, strangerCompany } from "./helpers/money99dAlone";
import { MISSING_ID } from "./helpers/routeReplies";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });
const DENIED = "Access denied: Voucher belongs to a different company";

async function strangers(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const company_id = await strangerCompany(w);
  const code = `${w.tag}X`;
  let serial = 0;
  const voucher = (voucher_type: string) =>
    insert("vouchers", {
      company_id,
      voucher_number: `${code}${++serial}`,
      voucher_type,
      voucher_date: "2026-05-04",
      total_amount: "10",
    });
  const account = await insert("ledger_accounts", { company_id, code, name: "Till", account_type: "Cash" });
  const supplier = await insert("suppliers", { company_id, code, legal_name: "S", email: "s@example.test" });
  const container = await insert("containers", {
    company_id,
    container_number: code,
    supplier_id: supplier,
    import_date: "2026-05-04",
  });
  return {
    insert,
    company_id,
    voucher,
    account,
    container,
    item: () => insert("stock_items", { company_id, code, name: "Bale", uom: "PCS" }),
  };
}

describe("a voucher of another company", () => {
  it("is neither shown nor changed", () =>
    erp(async (w) => {
      const s = await strangers(w);
      const journal = await s.voucher("Journal");
      const purchase = await s.voucher("Purchase");
      const mixed = await s.voucher("Mixed");
      const transfer = await s.voucher("StockTransfer");
      const before = await w.q("SELECT * FROM vouchers WHERE company_id = $1 ORDER BY id", [s.company_id]);
      const items = [{ stockItemId: 1, quantity: 1, rate: 1 }];

      await repliesAlone(w, registerVoucherQueryRoutes, [[`get /api/vouchers/${journal}`, null, 403, DENIED]]);
      await repliesAlone(w, registerVoucherPurchaseEditRoutes, [
        [`patch /api/vouchers/${purchase}/purchase`, { items }, 403, DENIED],
      ]);
      await repliesAlone(w, registerVoucherPurchaseUpdateRoutes, [
        [`patch /api/vouchers/${mixed}/adjustment`, { locationId: w.locationId, items }, 403, DENIED],
      ]);
      await repliesAlone(w, registerExactStockAdjustmentLifecycleRoutes, [
        [`patch /api/vouchers/${mixed}/adjustment`, {}, 403, "Voucher belongs to a different company"],
        [`delete /api/vouchers/${mixed}`, null, 403, DENIED],
      ]);
      await repliesAlone(w, registerExactStockTransferEditRoute, [
        [`patch /api/vouchers/${transfer}/transfer`, {}, 403, "Voucher belongs to a different company"],
      ]);
      await repliesAlone(w, registerCentralStockTransferDeleteRoutes, [
        [`delete /api/vouchers/${transfer}`, null, 403, DENIED],
      ]);
      await repliesAlone(w, registerGoldenCoastPosSettlementDeleteRoute, [
        [`delete /api/vouchers/${journal}`, null, 403, DENIED],
      ]);
      await repliesAlone(w, registerVoucherOptionalUpdateRoutes, [
        [`patch /api/vouchers/${journal}/optional`, { optional: true }, 403, DENIED],
        [`patch /api/vouchers/${MISSING_ID}/optional`, { optional: true }, 404, "Voucher not found"],
      ]);
      await repliesAlone(w, (app) => app.patch("/journal/:id", updateActiveJournal), [
        [`patch /journal/${journal}`, {}, 403, DENIED],
      ]);
      expect(await w.q("SELECT * FROM vouchers WHERE company_id = $1 ORDER BY id", [s.company_id])).toEqual(before);
    }));

  it("lends no line to an account of this company", () =>
    erp(async (w) => {
      const s = await strangers(w);
      const mine = await s.insert("ledger_accounts", {
        company_id: w.companyId,
        code: "TILL",
        name: "Till",
        account_type: "Cash",
      });
      const line = await s.insert("voucher_entries", {
        company_id: s.company_id,
        voucher_id: await s.voucher("Journal"),
        ledger_account_id: s.account,
        debit_amount: "10",
        credit_amount: "0",
      });
      await repliesAlone(w, registerVoucherEntryByAccountRoutes, [
        [
          "post /api/voucher-entries/transfer-account",
          { entryIds: [line], toAccountId: mine },
          403,
          "Some entries do not belong to the current company",
        ],
        [
          "post /api/voucher-entries/transfer-account",
          { entryIds: [MISSING_ID], toAccountId: mine },
          404,
          "Some entries were not found",
        ],
      ]);
      expect(await w.q("SELECT ledger_account_id FROM voucher_entries WHERE id = $1", [line])).toEqual([
        { ledger_account_id: s.account },
      ]);
    }));
});

describe("a master record of another company", () => {
  it("is neither shown nor changed", () =>
    erp(async (w) => {
      const s = await strangers(w);
      const item = await s.item();
      const foreignItem = "Access denied: Stock item belongs to a different company";
      await repliesAlone(w, registerStockItemDetailRoutes, [[`get /api/stock-items/${item}`, null, 403, foreignItem]]);
      await repliesAlone(w, registerStockItemWriteRoutes, [
        [`patch /api/stock-items/${item}`, { name: "Mine" }, 403, foreignItem],
        [`delete /api/stock-items/${item}`, null, 403, foreignItem],
      ]);
      await repliesAlone(w, registerLedgerAccountReadRoutes, [
        [`get /api/ledger-accounts/${s.account}`, null, 404, "Ledger account not found"],
      ]);
      await repliesAlone(w, registerLedgerAccountUpdateRoutes, [
        [
          `put /api/ledger-accounts/${s.account}`,
          { name: "Mine" },
          403,
          "Access denied: Account belongs to a different company",
        ],
      ]);
      const [location] = await w.q<{ id: number }>("SELECT id FROM locations WHERE company_id = $1", [w.companyId]);
      const waste = { locationId: location.id, dispatchDate: "2026-05-04" };
      await repliesAlone(w, registerStockAdjustmentWasteRoutes, [
        [
          "post /api/waste-dispatches",
          { ...waste, items: [{ stockItemId: item, quantity: 0 }] },
          400,
          "Each item must have stockItemId and positive quantity",
        ],
        [
          "post /api/waste-dispatches",
          { ...waste, items: [{ stockItemId: item, quantity: 1 }] },
          400,
          "Stock item not found",
        ],
      ]);
      expect(await w.q("SELECT name, deleted_at FROM stock_items WHERE id = $1", [item])).toEqual([
        { name: "Bale", deleted_at: null },
      ]);
      expect(await w.q("SELECT name FROM ledger_accounts WHERE id = $1", [s.account])).toEqual([{ name: "Till" }]);
    }));

  it("of a container keeps its number, its loaded items and its receipt", () =>
    erp(async (w) => {
      const s = await strangers(w);
      const loaded = await s.insert("supplier_container_loaded_items", {
        container_id: s.container,
        barcode: "B1",
        qty: 1,
      });
      const offload = await s.insert("container_offloads", {
        container_id: s.container,
        location_id: await s.insert("locations", { company_id: s.company_id, code: w.tag, name: "Yard" }),
        total_bales: 1,
        additional_cost_per_bale: 0,
        total_charges: 0,
        offloaded_at: "2026-05-04",
      });
      const loadedItems = (app: Parameters<typeof registerContainerLoadedItemCrudRoutes>[0]) =>
        registerContainerLoadedItemCrudRoutes(app, requireAuth);
      await repliesAlone(w, loadedItems, [
        [`patch /api/container-loaded-items/${loaded}`, { barcode: "B2" }, 403, "Access denied"],
        [`delete /api/container-loaded-items/${loaded}`, null, 403, "Access denied"],
      ]);
      await repliesAlone(w, registerContainerCrudRoutes, [
        [`delete /api/containers/${s.container}`, null, 403, "Access denied: Container belongs to a different company"],
        [`delete /api/containers/${MISSING_ID}`, null, 404, "Container not found"],
      ]);
      await repliesAlone(w, registerContainerDocumentsRoutes, [
        [`get /api/containers/${s.container}/export`, null, 404, "Container not found"],
      ]);
      await repliesAlone(w, registerOffloadDetailRoutes, [
        [`get /api/offloads/${offload}`, null, 403, "No access to this company"],
      ]);
      await s.insert("containers", {
        company_id: w.companyId,
        container_number: "TAKEN1",
        supplier_id: await s.insert("suppliers", {
          company_id: w.companyId,
          code: "S1",
          legal_name: "S",
          email: "m@example.test",
        }),
        import_date: "2026-05-04",
      });
      await repliesAlone(w, registerContainerNumberRoutes, [
        [`patch /api/containers/${s.container}/number`, { containerNumber: " " }, 400, "Container number is required"],
        [
          `patch /api/containers/${s.container}/number`,
          { containerNumber: "taken1" },
          409,
          'Container number "TAKEN1" is already in use',
        ],
      ]);
      expect(await w.q("SELECT barcode FROM supplier_container_loaded_items WHERE id = $1", [loaded])).toEqual([
        { barcode: "B1" },
      ]);
      expect(await w.q("SELECT container_number, deleted_at FROM containers WHERE id = $1", [s.container])).toEqual([
        { container_number: `${w.tag}X`, deleted_at: null },
      ]);
    }));
});
