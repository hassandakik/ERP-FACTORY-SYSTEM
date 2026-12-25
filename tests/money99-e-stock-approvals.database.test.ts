/** Stock approvals, imports and corrections: a changed or foreign record is refused. */
import { createHash } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";

import { db, type DbTransaction } from "../server/db";
import { readVerificationDestinationCodes } from "../server/services/container-loaded-items/readVerificationDestinationCodes";
import { previewBulkCorrection } from "../server/services/inventory/bulkStockCorrection";
import {
  capturePcCreditNoteEditTx,
  pcCreditNoteEditSnapshotTx,
} from "../server/services/inventory/creditNotePcCapture";
import {
  importLocationInventoryOnLan,
  lanCanImportInventory,
} from "../server/services/inventory/locationImportOfflineCapture";
import { chargeJournalLines } from "../server/services/inventory/stockTransferChargePosting";
import { repairTransferJournalGapsTx } from "../server/services/inventory/transfer-journal-repair/repairTransferJournalGaps";
import { snapshotSha256 } from "../server/services/shared/stockTransferOrderApprovedWorkbookSnapshot";
import { approvedWorkbook } from "../server/services/stock-transfer-order-wa-delivery-worker/stockTransferOrderWaDeliveryWorkerHelpers";
import { sweepStockTransferOrderWaDeliveries } from "../server/services/stock-transfer-order-wa-delivery-worker/stockTransferOrderWaDeliveryWorker";
import { ensureNoPendingFrozenRevisions } from "../server/services/stock-transfer-order-whats-app-approval-worker/stockTransferOrderWhatsAppBatchExecutionHelpers";
import { whileChanging, whileFailing } from "./helpers/money99aRoute";
import { asStoredEvidence, ledgerOf, voucherOf } from "./helpers/money99aVoucher";
import { DAY, stockRows } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const inTx = <T>(work: (tx: DbTransaction) => Promise<T>) => db.transaction(work);
type World = FactoryWorld & { s: Awaited<ReturnType<typeof stockRows>> };
const erp = <T>(work: (w: World) => Promise<T>) =>
  withFactoryWorld(async (w) => work(Object.assign(w, { s: await stockRows(w) })), { companyType: "erp" });
afterEach(() => vi.unstubAllEnvs());

/** An approved order batch with one frozen order workbook snapshot. */
async function approvedBatch(w: World) {
  const batch = await w.s.insert("stock_transfer_order_approval_batches", {
    company_id: w.companyId,
    destination_location_id: w.locationId,
    approval_group_chat_id: "1234567890@g.us",
    authorized_phone_e164: "+243900000000",
    created_by: "tester",
    status: "approved",
  });
  const [{ key }] = await w.q<{ key: string }>(
    "SELECT batch_key AS key FROM stock_transfer_order_approval_batches WHERE id=$1",
    [batch]
  );
  const snapshot = {
    companyName: "Company",
    destinationName: "Depot",
    transferDate: "2026-03-01",
    batchKey: key,
    orderNumbers: ["STO-1"],
    items: [{ stockItemName: "Sacks", sourceLocationName: "Source", quantity: 5 }],
  };
  await w.q(
    "INSERT INTO stock_transfer_order_approval_workbooks(company_id,batch_id,snapshot_json,snapshot_sha256) VALUES($1,$2,$3::jsonb,$4)",
    [w.companyId, batch, JSON.stringify(snapshot), snapshotSha256(snapshot)]
  );
  return batch;
}

it("an approval workbook another worker rendered first is only sent when it is whole", async () => {
  await erp(async (w) => {
    const render = /SET workbook_bytes=\$3/;
    const canceled = await approvedBatch(w);
    const withdrawn = await whileChanging(
      w,
      render,
      ["UPDATE stock_transfer_order_approval_batches SET status='cancelled' WHERE id=$1", [canceled]],
      () => approvedWorkbook(w.companyId, canceled)
    );
    expect(withdrawn).toBeNull();
    const store = `UPDATE stock_transfer_order_approval_workbooks
      SET workbook_bytes=$2, workbook_sha256=$3, filename='first.xlsx', rendered_at=now() WHERE batch_id=$1`;
    const bytes = Buffer.from("first");
    const hash = createHash("sha256").update(bytes).digest("hex");
    const first = await approvedBatch(w);
    const sent = await whileChanging(w, render, [store, [first, bytes, hash]], () =>
      approvedWorkbook(w.companyId, first)
    );
    expect([sent?.filename, sent?.hash]).toEqual(["first.xlsx", hash]);
    const damaged = await approvedBatch(w);
    await expect(
      whileChanging(w, render, [store, [damaged, bytes, "0".repeat(64)]], () => approvedWorkbook(w.companyId, damaged))
    ).rejects.toThrow("Concurrent approved Excel checksum mismatch.");
  });
});

it("a WhatsApp sweep that cannot read its queue sends nothing", async () => {
  await erp(async (w) => {
    expect(await whileFailing(w, /ORDER BY d\.batch_id/, () => sweepStockTransferOrderWaDeliveries())).toBe(0);
  });
});

it("an approval batch closes only when exactly its frozen revisions were decided", async () => {
  await erp(async (w) => {
    const batch = await approvedBatch(w);
    const voucher_id = await w.s.voucher("Stock Transfer");
    const transfer_id = await w.s.insert("stock_transfer_vouchers", {
      voucher_id,
      destination_location_id: w.locationId,
    });
    const revision = await w.s.insert("stock_transfer_revisions", {
      transfer_id,
      revision_number: 1,
      status: "pending",
    });
    await asStoredEvidence(w, () =>
      w.s.insert("stock_transfer_order_approval_batch_revisions", {
        batch_id: batch,
        company_id: w.companyId,
        transfer_id,
        revision_id: revision,
        revision_number_snapshot: 1,
      })
    );
    const close = (expected: number[]) =>
      inTx((tx) => ensureNoPendingFrozenRevisions(tx, w.companyId, batch, "DONE", expected));
    await expect(close([revision, revision + 1])).rejects.toThrow("The frozen revisions changed during approval.");
    await expect(close([revision])).rejects.toThrow("Some revisions were not resolved; rolling back the full batch.");
    await w.q("UPDATE stock_transfer_revisions SET status='approved' WHERE id=$1", [revision]);
    expect(await close([revision])).toMatchObject({ approved: 1, superseded: 0 });
  });
});

it("a linked container is checked against the codes of the buying company", async () => {
  await erp(async (w) => {
    const buyer = await w.one("INSERT INTO companies(name,code) VALUES($1,$2) RETURNING id", [
      `${w.tag} Buyer`,
      `${w.tag}B`.slice(-10),
    ]);
    const codes = () =>
      readVerificationDestinationCodes(9_000_001, w.companyId, buyer, [{ barcode: "EG12-LSHI" }, { barcode: "X" }]);
    expect([...(await codes())]).toEqual([["EG12-LSHI", "EG12"]]);
    const item = async (company_id: number, code: string) =>
      w.s.insert("stock_items", { company_id, code, name: code, uom: "PCS" });
    const source = await item(w.companyId, "EG12-LSHI");
    const destination = await item(buyer, "SHIRT");
    await asStoredEvidence(w, async () => {
      const line = (po_id: number, stock_item_id: number) =>
        w.s.insert("po_line_items", {
          po_id,
          stock_item_id,
          item_name: "B",
          quantity: "1",
          rate: "1",
          line_total: "1",
        });
      const trade_id = await w.s.insert("intercompany_trades", {
        relationship_id: 9_000_001,
        physical_container_id: 9_000_001,
        source_company_id: w.companyId,
        destination_company_id: buyer,
        original_supplier_po_id: 9_000_001,
        destination_po_id: 9_000_002,
        state: "active",
      });
      await w.s.insert("intercompany_trade_line_links", {
        trade_id,
        original_excel_row: 1,
        source_line_id: await line(9_000_001, source),
        destination_line_id: await line(9_000_002, destination),
      });
    });
    // The buyer filed the item under another code, so the derived code no longer holds.
    expect([...(await codes())]).toEqual([]);
  });
});

it("a bulk correction leaves production of a closed period alone", async () => {
  await erp(async (w) => {
    const item = await w.s.item("Shirts");
    const line = { item, quantity: "10", rate: "5", total: "50" };
    await w.s.adjustment("Production", line, { location_id: w.locationId, optional: false });
    const [{ name }] = await w.q<{ name: string }>("SELECT name FROM locations WHERE id=$1", [w.locationId]);
    const preview = () =>
      previewBulkCorrection(w.companyId, [{ date: DAY, location: name, name: "Shirts", produced: 10 }]);
    expect((await preview())[0].match).toMatchObject({ produced: 10 });
    const closing_voucher_id = await voucherOf(w, []);
    const retained_earnings_account_id = await ledgerOf(w, "RETAINED", "Equity");
    await w.s.insert("fiscal_period_closures", {
      company_id: w.companyId,
      closing_voucher_id,
      retained_earnings_account_id,
      closed_by_user_id: w.userId,
      period_start_date: "2026-05-01",
      period_end_date: "2026-05-31",
      net_income: "0",
      total_income: "0",
      total_expense: "0",
      status: "CLOSED",
    });
    expect(await preview()).toEqual([
      { match: null, message: "Closed accounting period: cannot edit historical voucher." },
    ]);
  });
});

it("a missing transfer movement is only added next to the issue that left it out", async () => {
  await erp(async (w) => {
    const item = await w.s.item("Shirts");
    const shop = await w.s.place("Shop");
    const voucher_id = await w.s.voucher("Stock Transfer", { optional: false });
    const transferId = await w.s.insert("stock_transfer_vouchers", {
      voucher_id,
      destination_location_id: shop,
      inventory_applied: true,
    });
    await w.s.insert("stock_transfer_items", {
      transfer_id: transferId,
      stock_item_id: item,
      source_location_id: w.locationId,
      quantity: "2",
      rate: "5",
      total_amount: "10",
    });
    const [missing] = [
      {
        transferId,
        stockItemId: item,
        sourceLocationId: w.locationId,
        destinationLocationId: shop,
        quantity: "2",
        unitCost: "5",
        openedByRevision: 3,
      },
    ];
    await w.q("INSERT INTO phase3_inventory_valuation_cutovers(company_id,movement_cutoff_id) VALUES($1,0)", [
      w.companyId,
    ]);
    await expect(
      inTx((tx) => repairTransferJournalGapsTx(tx, { companyId: w.companyId, gaps: [missing] }))
    ).rejects.toMatchObject({ reason: `transfer ${transferId} has no revision 3 for item ${item}` });
    expect(await w.q("SELECT id FROM canonical_stock_movements WHERE stock_item_id=$1", [item])).toEqual([]);
  });
});

it("a location import on the LAN skips a row that changes nothing", async () => {
  await erp(async (w) => {
    await w.s.item("Shirts");
    const [{ code }] = await w.q<{ code: string }>("SELECT code FROM stock_items WHERE company_id=$1", [w.companyId]);
    const req = { session: { userId: w.userId, username: w.username }, headers: {} } as Parameters<
      typeof importLocationInventoryOnLan
    >[0];
    const done = await importLocationInventoryOnLan(req, {
      companyId: w.companyId,
      location: { id: w.locationId, name: "Main" },
      items: [{ Item_barcode: code, quantity: "0" }] as Parameters<typeof importLocationInventoryOnLan>[1]["items"],
    });
    expect(done).toMatchObject({ skipped: [{ code, reason: "zero quantity" }], updated: [], errors: [] });
  });
});

it("transfer charges need Stock in Hand to be an active asset", async () => {
  await erp(async (w) => {
    await ledgerOf(w, "STOCK_IN_HAND", "Expense", { name: "Stock in Hand" });
    await expect(inTx((tx) => chargeJournalLines(tx, w.companyId, []))).rejects.toThrow(
      "Stock in Hand must be an active asset."
    );
  });
});

it("a location import on the LAN follows the user's stock adjustment permission", async () => {
  await erp(async (w) => {
    const may = (currentRole: string) =>
      lanCanImportInventory(
        { session: { currentRole, userId: w.userId } } as Parameters<typeof lanCanImportInventory>[0],
        w.companyId
      );
    expect(await may("Developer")).toBe(true);
    expect(await may("Normal User")).toBe(false);
  });
});

it("a credit note edit on an offline PC needs the note's digest", async () => {
  await erp(async (w) => {
    vi.stubEnv("OFFLINE_PC_LOCAL_MODE", "entry");
    const actor = { userId: w.userId, username: w.username };
    const edit = { companyId: w.companyId, voucherId: 5, input: { items: "none" }, actor };
    expect(await inTx((tx) => pcCreditNoteEditSnapshotTx(tx, w.companyId, -1))).toBeNull();
    for (const beforeSha256 of [null, "not a digest"])
      await expect(inTx((tx) => capturePcCreditNoteEditTx(tx, { ...edit, beforeSha256 }))).rejects.toMatchObject({
        statusCode: 423,
        message: "OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED",
      });
  });
});
