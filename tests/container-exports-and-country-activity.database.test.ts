/**
 * What an ERP company can export of a container (its own, or one it bought
 * through a linked Properties trade), and the day-by-day container activity
 * the dashboard shows for every ERP company.
 */
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";

import { toArrayBuffer } from "../server/lib/bufferCompatibility";
import { rowInserter } from "./helpers/insertRow";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { call, expectReplies, ok } from "./helpers/routeReplies";

/** One container without orders, one with an empty order, one offloaded with goods. */
async function containers(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const company_id = w.companyId;
  const supplier_id = await insert("suppliers", { company_id, code: "MILL", legal_name: "Mill", email: "" });
  const item = await insert("stock_items", { company_id, code: "SI", name: "Bales", uom: "kg" });
  const container = (container_number: string, extra: object = {}) =>
    insert("containers", { company_id, supplier_id, container_number, import_date: "2026-05-01", ...extra });
  const order = (container_id: number, po_number: string) =>
    insert("purchase_orders", { company_id, container_id, supplier_id, po_number, items_total: "40", freight: "5" });
  const bare = await container("BARE");
  const empty = await container("EMPTY");
  await order(empty, "PO-EMPTY");
  const full = await container("FULL", {
    items_total: "40",
    charges_total: "5",
    grand_total: "45",
    shop_name: "North",
  });
  const po_id = await order(full, "PO-FULL");
  await insert("po_line_items", {
    po_id,
    stock_item_id: item,
    item_name: "Bales as ordered",
    quantity: "4",
    rate: "10",
    line_total: "40",
  });
  const offload_id = await insert("container_offloads", {
    container_id: full,
    location_id: w.locationId,
    total_bales: "4",
    additional_cost_per_bale: "0",
  });
  await insert("container_offload_items", {
    offload_id,
    stock_item_id: item,
    quantity: "4",
    rate: "10",
    total_value: "40",
  });
  return { bare, empty, full };
}

describe("container exports", () => {
  it("export one container with its orders and offload, or with none", async () => {
    await withFactoryWorld(
      async (w) => {
        const c = await containers(w);
        expect(await ok(w, "get", `/api/containers/${c.bare}/export`)).toMatchObject({
          container: { containerNumber: "BARE", supplierName: "Mill", numberPlate: "", itemsTotal: "0.00" },
          purchaseOrders: [],
          offload: null,
        });
        const full = await ok(w, "get", `/api/containers/${c.full}/export`);
        expect(full.container).toMatchObject({ itemsTotal: "40.00", chargesTotal: "5.00", grandTotal: "45.00" });
        expect(full.purchaseOrders[0].lineItems).toEqual([
          { stockItemCode: "SI", stockItemName: "Bales", quantity: "4.000", rate: "10.00", lineTotal: "40.00" },
        ]);
        expect(full.offload).toMatchObject({
          totalBales: "4.000",
          offloadItems: [
            { stockItemCode: "SI", stockItemName: "Bales", quantity: "4.000", rate: "10.00", totalValue: "40.00" },
          ],
        });
        await expectReplies(w, [
          ["get", "/api/containers/x/export", null, 400, "Invalid id"],
          ["get", "/api/containers/2147481900/export", null, 404, "Container not found"],
        ]);
      },
      { companyType: "erp" }
    );
  });

  it("put every container on its own sheet", async () => {
    await withFactoryWorld(
      async (w) => {
        await containers(w);
        const chunks: Buffer[] = [];
        const reply = await w.agent
          .get("/api/containers/export-all")
          .buffer()
          .parse((res, done) => {
            res.on("data", (chunk: Buffer) => chunks.push(chunk));
            res.on("end", () => done(null, Buffer.concat(chunks)));
          });
        expect(reply.status).toBe(200);
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(toArrayBuffer(reply.body));
        const rows = (sheet: string) => {
          const found: string[] = [];
          workbook.getWorksheet(sheet)?.eachRow((row) => {
            const cells: string[] = [];
            row.eachCell((cell) => cells.push(cell.text));
            found.push(cells.join("|"));
          });
          return found;
        };
        expect(workbook.worksheets.map((sheet) => sheet.name).sort()).toEqual(["BARE", "EMPTY", "FULL"]);
        expect(rows("BARE").some((row) => row.startsWith("PURCHASE ORDER"))).toBe(false);
        expect(rows("EMPTY")).toContain("PURCHASE ORDER: PO-EMPTY");
        expect(rows("EMPTY").some((row) => row.startsWith("Stock Code"))).toBe(false);
        const full = rows("FULL");
        const order = full.indexOf("PURCHASE ORDER: PO-FULL");
        expect(full.slice(1, order)).toEqual([
          "Container Number|FULL",
          "Supplier|Mill",
          "Status|OTW",
          "Import Date|2026-05-01",
          "Items Total|40.00",
          "Charges Total|5.00",
          "Grand Total|45.00",
        ]);
        expect(full.filter((row) => row === "SI|Bales|4.000|10.00|40.00")).toHaveLength(2);
        expect(full).toContain("Total Bales|4.000");
      },
      { companyType: "erp" }
    );
  });

  it("show a linked buyer its own order and never the source company's cost", async () => {
    await withFactoryWorld(
      async (w) => {
        const linked = await createIntercompanyTradeWorld(w.client, { landed: "100.00", quantity: 4 });
        const trade = await linked.trade("A", "OTW", "130.00");
        const url = `/api/containers/${trade.containerId}/export`;
        await expectReplies(w, [["get", url, null, 404, "Container not found"]]);
        await w.q("INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Owner')", [
          w.userId,
          linked.destinationCompanyId,
        ]);
        await ok(w, "post", "/api/auth/set-company", { companyId: linked.destinationCompanyId });
        const view = await ok(w, "get", url);
        expect(view.container).toMatchObject({
          supplierName: linked.sourceName,
          itemsTotal: "100.00",
          chargesTotal: "0.00",
          grandTotal: "100.00",
          ratePerKg: null,
          totalKg: null,
          itemName: null,
        });
        expect(view.purchaseOrders).toHaveLength(1);
        expect(view.purchaseOrders[0].lineItems).toEqual([expect.objectContaining({ lineTotal: "130.00" })]);
        expect(view.offload).toBeNull();
      },
      { companyType: "erp" }
    );
  });
});

describe("container activity of the ERP companies", () => {
  it("lists the containers imported and offloaded on each day", async () => {
    await withFactoryWorld(
      async (w) => {
        const c = await containers(w);
        await w.q("UPDATE containers SET created_at = '2026-05-03T10:00:00Z' WHERE company_id = $1", [w.companyId]);
        await w.q("UPDATE containers SET created_at = '2026-05-01T10:00:00Z' WHERE id = $1", [c.bare]);
        await w.q("UPDATE container_offloads SET offloaded_at = '2026-05-03T12:00:00Z' WHERE container_id = $1", [
          c.full,
        ]);
        const url = "/api/stats/country-activity?startDate=2026-05-01&endDate=2026-05-03";
        const activity = await ok(w, "get", url);
        expect(activity).toMatchObject({ days: 3, dateSeries: ["2026-05-03", "2026-05-02", "2026-05-01"] });
        const [company] = activity.companies;
        expect(company).toMatchObject({ totalOffloads: 1, totalPurchases: 3 });
        const [location] = await w.q("SELECT name FROM locations WHERE id = $1", [w.locationId]);
        const shown = (id: number, containerNumber: string, shopName: string | null) => ({
          id,
          containerNumber,
          supplierCode: "MILL",
          shopName,
        });
        expect(company.days).toEqual([
          {
            date: "2026-05-03",
            offloads: 1,
            purchases: 2,
            locations: [expect.objectContaining({ locationId: w.locationId, locationName: location.name, count: 1 })],
            containers: [{ id: c.full, containerNumber: "FULL", supplierCode: "MILL", locationName: location.name }],
            importedContainers: [shown(c.empty, "EMPTY", null), shown(c.full, "FULL", "North")],
          },
          { date: "2026-05-02", offloads: 0, purchases: 0, locations: [], containers: [], importedContainers: [] },
          {
            date: "2026-05-01",
            offloads: 0,
            purchases: 1,
            locations: [],
            containers: [],
            importedContainers: [shown(c.bare, "BARE", null)],
          },
        ]);
        const quiet = await call(w, "get", "/api/stats/country-activity?days=0");
        expect(quiet.body).toMatchObject({ days: 1, companies: [{ totalOffloads: 0 }] });
      },
      { companyType: "erp" }
    );
  });
});
