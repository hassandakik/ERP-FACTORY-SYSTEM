/**
 * One stock item at one shop, seen month by month, as a full movement list and
 * as the monthly in/out detail: transfers both ways, production and
 * consumption, credit and debit notes, container receipts and sales, including
 * the old rows that carry no cost or no selling price.
 */
import { describe, expect, it } from "vitest";

import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, MISSING_ID, ok } from "./helpers/routeReplies";

interface Movement {
  date: string;
  particulars: string;
  vchType: string;
  inwardQty: number;
  inwardRate: number | null;
  inwardValue: number;
  outwardQty: number;
}

async function seedMovements(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const item = await insert("stock_items", {
    company_id: w.companyId,
    code: `${w.tag}I`,
    name: "Summer mix",
    uom: "BALE",
  });
  const depot = await insert("locations", { company_id: w.companyId, code: `${w.tag}D`, name: "Depot" });
  let seq = 0;
  const voucher = (type: string, day: number) =>
    insert("vouchers", {
      company_id: w.companyId,
      voucher_type: type,
      voucher_number: `${w.tag}-${++seq}`,
      voucher_date: `2026-03-${String(day).padStart(2, "0")}`,
      location_id: w.locationId,
      total_amount: "0",
    });
  const transfer = async (day: number, from: number | null, to: number, quantity: string, total: string) => {
    const id = await insert("stock_transfer_vouchers", {
      voucher_id: await voucher("Stock Transfer", day),
      source_location_id: from,
      destination_location_id: to,
    });
    await insert("stock_transfer_items", {
      transfer_id: id,
      stock_item_id: item,
      source_location_id: from,
      quantity,
      rate: "10",
      total_amount: total,
    });
  };
  const adjust = async (day: number, type: string, quantity: string, total: string) => {
    const id = await insert("stock_adjustment_vouchers", {
      voucher_id: await voucher("Stock Adjustment", day),
      location_id: w.locationId,
      adjustment_type: type,
    });
    await insert("stock_adjustment_items", {
      adjustment_id: id,
      stock_item_id: item,
      quantity,
      rate: "10",
      total_amount: total,
    });
  };
  const note = async (day: number, type: string, quantity: string) =>
    insert("credit_note_items", {
      voucher_id: await voucher(type, day),
      stock_item_id: item,
      location_id: w.locationId,
      quantity,
      rate: "15",
      total_value: "30",
      inventory_cost: "10",
    });
  const sale = async (day: number, quantity: string, prices: [string, string, string, string]) =>
    insert("sales_items", {
      voucher_id: await voucher("Sales", day),
      stock_item_id: item,
      quantity,
      cost_price: prices[0],
      total_cost: prices[1],
      selling_price: prices[2],
      total_sales: prices[3],
      profit: "0",
    });

  const supplier = await insert("suppliers", {
    company_id: w.companyId,
    code: `${w.tag}S`,
    legal_name: "Mill",
    email: "mill@example.test",
  });
  const container = await insert("containers", {
    company_id: w.companyId,
    container_number: `${w.tag}C`,
    supplier_id: supplier,
    import_date: "2026-02-20",
    status: "OFFLOADED",
  });
  const po = await insert("purchase_orders", {
    company_id: w.companyId,
    container_id: container,
    supplier_id: supplier,
    po_number: `${w.tag}PO`,
  });
  await insert("po_line_items", {
    po_id: po,
    stock_item_id: item,
    item_name: "Summer mix",
    quantity: "20",
    rate: "9",
    line_total: "180",
  });
  await insert("container_offloads", {
    container_id: container,
    location_id: w.locationId,
    additional_cost_per_bale: "1",
    total_bales: "20",
    offloaded_at: "2026-03-02T09:00:00Z",
  });

  await transfer(3, depot, w.locationId, "4", "40");
  await transfer(4, w.locationId, depot, "3", "30");
  await transfer(5, null, w.locationId, "2", "20");
  await adjust(6, "Production", "5", "50");
  await adjust(7, "Consumption", "-2", "-20");
  await note(8, "Credit Note", "2");
  await note(9, "Debit Note", "1");
  await sale(10, "2", ["10", "20", "15", "30"]);
  await sale(11, "1", ["10", "0", "0", "15"]);
  await sale(12, "1", ["0", "0", "0", "16"]);
  await sale(13, "1", ["0", "0", "17", "0"]);
  await sale(14, "1", ["0", "0", "0", "0"]);
  return { item, depot };
}

const brief = (rows: Movement[]) =>
  rows
    .filter((row) => row.particulars !== "Opening Balance")
    .map((row) => [row.date.slice(0, 10), row.vchType, row.inwardQty, row.outwardQty]);

describe("one item's movements at one shop", () => {
  it("lists every kind of movement with its direction, from the month page and the full list", () =>
    withFactoryWorld(
      async (w) => {
        const { item } = await seedMovements(w);
        const base = `/api/locations/${w.locationId}/stock-items/${item}`;
        const month: { transactions: Movement[] } = await ok(w, "get", `${base}/vouchers/2026/3`);
        expect(brief(month.transactions).map(([date, ...rest]) => [Number(String(date).slice(8)), ...rest])).toEqual([
          [2, "PO Offload", 20, 0],
          [3, "Stock Transfer", 4, 0],
          [4, "Stock Transfer", 0, 3],
          [5, "Stock Transfer", 2, 0],
          [6, "Production", 5, 0],
          [7, "Consumption", 0, 2],
          [8, "Credit Note", 2, 0],
          [9, "Debit Note", 0, 1],
          [10, "POS", 0, 2],
          [11, "POS", 0, 1],
          [12, "POS", 0, 1],
          [13, "POS", 0, 1],
          [14, "POS", 0, 1],
        ]);
        const names = month.transactions.map((row) => row.particulars);
        expect(names).toEqual(expect.arrayContaining(["From Depot", "To Depot", "From Unknown"]));
        const offload = month.transactions.find((row) => row.vchType === "PO Offload");
        expect(offload).toMatchObject({ inwardRate: 10, inwardValue: 200 });

        const all = await ok(w, "get", `${base}/transactions?startDate=2026-03-01&endDate=2026-03-31`);
        const listed: Movement[] = all.transactions ?? all;
        expect(brief(listed)).toHaveLength(13);
        expect(brief(listed).reduce((sum, row) => sum + Number(row[2]) - Number(row[3]), 0)).toBe(21);
        await expectReplies(w, [
          ["get", `${base}/transactions`, null, 400],
          ["get", `/api/locations/${MISSING_ID}/stock-items/${item}/vouchers/2026/3`, null, 404],
        ]);
      },
      { companyType: "erp" }
    ));

  it("values a sale without a cost or price from whatever the row does carry", () =>
    withFactoryWorld(
      async (w) => {
        const { item, depot } = await seedMovements(w);
        interface Line {
          type: string;
          qty: number;
          value: number;
          sellingRate: number;
          sellingValue: number;
        }
        const url = (location: number, query: string) =>
          `/api/locations/${location}/stock-items/${item}/monthly-detail?${query}`;
        const linesAt = async (location: number): Promise<Line[]> => {
          const detail = await ok(w, "get", url(location, "year=2026&month=3"));
          return Object.values<unknown>(detail).filter(Array.isArray).flat();
        };
        const lines = await linesAt(w.locationId);
        const sales = lines.filter((line) => line.type === "Sale");
        expect(sales.map((line) => [line.qty, line.value, line.sellingRate, line.sellingValue])).toEqual([
          [2, 20, 15, 30],
          [1, 10, 15, 15],
          [1, 16, 16, 16],
          [1, 17, 17, 17],
          [1, 0, 0, 0],
        ]);
        expect(lines.map((line) => line.type)).toEqual(
          expect.arrayContaining(["Adjustment (Consumption)", "Adjustment (Production)", "Transfer In", "Transfer Out"])
        );
        expect((await linesAt(depot)).map((line) => [line.type, line.qty])).toEqual([
          ["Transfer In", 3],
          ["Transfer Out", 4],
        ]);
        await expectReplies(w, [
          ["get", url(w.locationId, "year=2026&month=13"), null, 400, "Invalid year/month"],
          ["get", url(w.locationId, "month=3"), null, 400, "Invalid year/month"],
        ]);
      },
      { companyType: "erp" }
    ));
});
