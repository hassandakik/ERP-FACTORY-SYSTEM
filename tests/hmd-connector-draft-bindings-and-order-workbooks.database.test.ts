/**
 * HMD connector pieces called as the connector calls them: POS drafts of
 * several items whose plan goes stale before it is applied, and the limits on
 * the purchase workbooks it will read.
 */
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";

import { defined } from "@shared/defined";
import { createHmdPosDraftBindings } from "../server/services/hmdConnector/posDraftBindings";
import { createHmdPurchaseImportServices } from "../server/services/hmdConnector/purchaseImportBindings";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const COMMIT = "a".repeat(40);

function actorOf(w: FactoryWorld) {
  return {
    employeeId: w.userId,
    authEpoch: "auth-1",
    enrollmentEpoch: "enrollment-1",
    clientId: "client",
    familyId: "family",
    resource: "https://hmd-test.invalid/mcp",
  };
}

/** The four draft operations bound to this world's client, person and company. */
function drafts(w: FactoryWorld) {
  const bindings = createHmdPosDraftBindings({ erpCommit: COMMIT });
  type Request = Parameters<(typeof bindings)[number]["authorize"]>[3];
  const actor = actorOf(w);
  const mutation = (key: string) => {
    const binding = defined(
      bindings.find((entry) => entry.key === key),
      key
    );
    if (!("applyTx" in binding)) throw new Error(`${key} does not write`);
    const plan = async (request: Request) => {
      const planned = await binding.plan(w.client, actor, w.companyId, request);
      if (planned.status !== "ready") throw new Error(planned.code);
      return { companyId: w.companyId, operation: binding.key as "draft_create", request, effect: planned.effect };
    };
    const apply = async (plan: Parameters<typeof binding.applyTx>[3]) =>
      binding.applyTx(w.client, actor, w.companyId, plan, "key");
    return { plan, apply };
  };
  const reader = defined(
    bindings.find((entry) => entry.key === "pos_draft"),
    "pos_draft"
  );
  const read = async (request: Request) => {
    if (!("read" in reader)) throw new Error("pos_draft does not read");
    return reader.read(w.client, actor, w.companyId, request);
  };
  return { create: mutation("draft_create"), update: mutation("draft_update"), remove: mutation("draft_delete"), read };
}

async function shop(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const item = (code: string) =>
    insert("stock_items", { company_id: w.companyId, code, name: code, uom: "BALE", selling_price: "7.5" });
  const items = [await item("DRA"), await item("DRB")];
  await insert("inventory", {
    company_id: w.companyId,
    location_id: w.locationId,
    stock_item_id: items[0],
    quantity: "20",
    average_rate: "4",
    total_value: "80",
  });
  const request = (reference: string, notes = "") => ({
    locationId: w.locationId,
    // Named highest id first: the draft is read back in item order.
    items: [
      { stockItemId: items[1], quantity: "1.000", rate: "5.00", amount: "5.00" },
      { stockItemId: items[0], quantity: "2.000", rate: "7.50", amount: "15.00" },
    ],
    notes,
    total: "20.00",
    clientReference: reference,
  });
  return { items, request };
}

describe("POS drafts through the connector", () => {
  it("creates a draft of two items, changes it, and deletes it without moving stock", async () => {
    await withFactoryWorld(async (w) => {
      const { items, request } = await shop(w);
      const { create, update, remove, read } = drafts(w);
      const created = await create.apply(await create.plan(request("ref-1")));
      const draftId = Number(created.receiptId.split("-").at(-1));
      const scope = { draftId, locationId: w.locationId };
      const seen = (await read(scope)) as { revision: string };
      expect(seen).toMatchObject({
        draftId,
        notes: "",
        total: "20.00",
        items: [{ stockItemId: items[0] }, { stockItemId: items[1] }],
      });
      // The same client reference never makes a second draft.
      await expect(create.plan(request("ref-1"))).rejects.toThrow("HMD POS draft source already used");

      const { clientReference: _reference, ...fields } = request("ref-1");
      const same = { ...fields, draftId, expectedRevision: seen.revision };
      await expect(update.plan(same)).rejects.toThrow("HMD POS draft already matches");
      await expect(update.plan({ ...same, expectedRevision: "old" })).rejects.toThrow("HMD POS draft revision changed");
      const change = { ...same, notes: "Hold until Friday", items: [fields.items[1]], total: "15.00" };
      expect(await update.apply(await update.plan(change))).toMatchObject({
        receiptId: `pos-draft-update-${draftId}`,
      });
      const after = (await read(scope)) as { revision: string };
      expect(after).toMatchObject({ notes: "Hold until Friday", total: "15.00", items: [{ stockItemId: items[0] }] });

      const removal = { ...scope, expectedRevision: after.revision, reason: "Customer left" };
      await expect(remove.plan({ ...removal, expectedRevision: "old" })).rejects.toThrow("revision changed");
      await remove.apply(await remove.plan(removal));
      await expect(read(scope)).rejects.toThrow("HMD POS draft unavailable");
      const audits = await w.q(
        "SELECT action FROM audit_log WHERE company_id = $1 AND table_name = 'hmd_pos_draft' ORDER BY id",
        [w.companyId]
      );
      expect(audits.map((row) => row.action)).toEqual(["create", "update", "delete"]);
      expect(await w.q("SELECT quantity::text FROM inventory WHERE company_id = $1", [w.companyId])).toEqual([
        { quantity: "20.000" },
      ]);
    });
  });

  it("does not apply an approved plan after the stock, the item or the person's access changed", async () => {
    await withFactoryWorld(async (w) => {
      const { items, request } = await shop(w);
      const { create, update, remove, read } = drafts(w);
      const plan = await create.plan(request("ref-2", "First"));
      await w.q("UPDATE inventory SET quantity = 19 WHERE company_id = $1", [w.companyId]);
      await expect(create.apply(plan)).rejects.toThrow("HMD approved POS draft plan changed");
      const created = await create.apply(await create.plan(request("ref-2", "First")));
      const scope = { draftId: Number(created.receiptId.split("-").at(-1)), locationId: w.locationId };
      const { revision } = (await read(scope)) as { revision: string };
      const { clientReference: _reference, ...fields } = request("ref-2", "Second");
      const edit = await update.plan({ ...fields, ...scope, expectedRevision: revision });
      const removal = await remove.plan({ ...scope, expectedRevision: revision, reason: "Duplicate" });

      await w.q("UPDATE inventory SET quantity = 18 WHERE company_id = $1", [w.companyId]);
      await expect(update.apply(edit)).rejects.toThrow("HMD approved POS draft plan changed");
      await expect(remove.apply(removal)).rejects.toThrow("HMD approved POS draft plan changed");

      await w.q("UPDATE users SET active = false WHERE id = $1", [w.userId]);
      for (const attempt of [create.apply(plan), update.apply(edit), remove.apply(removal)]) {
        await expect(attempt).rejects.toThrow("HMD access revoked");
      }
      await w.q("UPDATE users SET active = true WHERE id = $1", [w.userId]);
      await w.q("UPDATE stock_items SET active = false WHERE id = $1", [items[0]]);
      await expect(create.plan(request("ref-3"))).rejects.toThrow("HMD POS draft item scope changed");
      expect(await read(scope)).toMatchObject({ notes: "First", total: "20.00" });
    });
  });

  it("needs a pinned revision and a database transaction", async () => {
    expect(() => createHmdPosDraftBindings({ erpCommit: "main" })).toThrow("Invalid HMD ERP revision");
    expect(() => createHmdPurchaseImportServices({ erpCommit: "main" })).toThrow("Invalid HMD ERP revision");
    await withFactoryWorld(async (w) => {
      const reader = defined(
        createHmdPosDraftBindings({ erpCommit: COMMIT }).find((b) => b.key === "pos_draft"),
        "pos_draft"
      );
      if (!("read" in reader)) throw new Error("pos_draft does not read");
      await expect(reader.read(null, actorOf(w), w.companyId, { draftId: 1, locationId: 1 })).rejects.toThrow(
        "HMD transaction required"
      );
    });
  });
});

describe("purchase workbooks the connector reads", () => {
  const limits = {
    maxRows: 10,
    maxColumns: 5,
    maxCellChars: 20,
    maxFileBytes: 200_000,
    maxExpandedBytes: 1_000_000,
    maxZipEntries: 50,
  };
  const { decodeXlsx } = createHmdPurchaseImportServices({ erpCommit: COMMIT });
  const book = async (fill: (sheet: ExcelJS.Worksheet, workbook: ExcelJS.Workbook) => void) => {
    const workbook = new ExcelJS.Workbook();
    fill(workbook.addWorksheet("Purchase"), workbook);
    return new Uint8Array(await workbook.xlsx.writeBuffer());
  };
  const read = async (bytes: Uint8Array, over: Partial<typeof limits> = {}) =>
    decodeXlsx(null, bytes, { ...limits, ...over });

  it("reads plain and formatted text, numbers and empty cells", async () => {
    const bytes = await book((sheet) => {
      sheet.addRow(["PO", 2.5, null, "x"]);
      sheet.getCell("A2").value = { richText: [{ text: "Bold " }, { text: "name" }] };
    });
    const rows = await read(bytes);
    expect(rows[0].slice(0, 4)).toEqual(["PO", "2.5", "", "x"]);
    expect(rows[1][0]).toBe("Bold name");
  });

  it("refuses dates, formulas, links, errors and hidden or extra sheets", async () => {
    const cell = (value: ExcelJS.CellValue) => book((sheet) => void (sheet.getCell("A1").value = value));
    const unsupported = "Dates, formulas and hyperlinks are not supported in purchase workbooks";
    await expect(read(await cell(new Date("2026-05-01")))).rejects.toThrow(unsupported);
    await expect(read(await cell({ formula: "1+1", result: 2 }))).rejects.toThrow(unsupported);
    await expect(read(await cell({ text: "x", hyperlink: "https://example.test" }))).rejects.toThrow(unsupported);
    await expect(read(await cell({ error: "#N/A" }))).rejects.toThrow("Unsupported XLSX cell type");
    const two = await book((sheet, workbook) => {
      sheet.addRow(["a"]);
      workbook.addWorksheet("Hidden", { state: "hidden" }).addRow(["b"]);
    });
    await expect(read(two)).rejects.toThrow("Exactly one visible worksheet is required");
  });

  it("refuses a workbook over any of its limits", async () => {
    const bytes = await book((sheet) => {
      sheet.addRow(["one", "two"]);
      sheet.addRow(["three", "a cell of more than twenty characters"]);
    });
    await expect(read(bytes, { maxFileBytes: 100 })).rejects.toThrow("XLSX is too large");
    await expect(read(bytes, { maxZipEntries: 1 })).rejects.toThrow("XLSX has too many parts");
    await expect(read(bytes, { maxExpandedBytes: 100 })).rejects.toThrow("XLSX expands beyond the import limit");
    await expect(read(bytes, { maxColumns: 1 })).rejects.toThrow("Max column count (1) exceeded");
    await expect(read(bytes)).rejects.toThrow("XLSX cell is too long");
    await expect(read(new Uint8Array(200))).rejects.toThrow();
  });
});
