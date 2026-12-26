/** Stock rows, short balance reads and single-statement failures for the stock rule suites. */
import { vi } from "vitest";

import { rowInserter } from "./insertRow";
import type { FactoryWorld } from "./rolledBackFactoryApp";

export const DAY = "2026-05-04";

/** An item, a second location and builders for the stock documents of one company. */
export async function stockRows(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const company_id = w.companyId;
  let serial = 0;
  const item = (name: string, over: Record<string, unknown> = {}) =>
    insert("stock_items", { company_id, code: `${w.tag}${++serial}`, name, uom: "PCS", ...over });
  const place = (name: string) => insert("locations", { company_id, code: `${w.tag}P${++serial}`, name });
  const account = (code: string, account_type: string, over: Record<string, unknown> = {}) =>
    insert("ledger_accounts", { company_id, code, name: code, account_type, ...over });
  const hold = (
    location_id: number,
    stock_item_id: number,
    quantity: string,
    average_rate: string,
    total_value: string
  ) => insert("inventory", { company_id, location_id, stock_item_id, quantity, average_rate, total_value });
  const voucher = (voucher_type: string, over: Record<string, unknown> = {}) =>
    insert("vouchers", {
      company_id,
      voucher_number: `${w.tag}-${++serial}`,
      voucher_type,
      voucher_date: DAY,
      total_amount: "0",
      ...over,
    });
  /** An adjustment voucher with one line; the quantity is signed as the form stores it. */
  const adjustment = async (
    adjustment_type: string,
    line: { item: number; quantity: string; rate: string; total: string },
    over: Record<string, unknown> = {}
  ) => {
    const voucher_id = await voucher(adjustment_type, over);
    const location_id = Number(over.location_id ?? w.locationId);
    const adjustment_id = await insert("stock_adjustment_vouchers", { voucher_id, location_id, adjustment_type });
    const line_id = await insert("stock_adjustment_items", {
      adjustment_id,
      stock_item_id: line.item,
      quantity: line.quantity,
      rate: line.rate,
      total_amount: line.total,
    });
    return { voucher_id, adjustment_id, line_id };
  };
  const supplier = () =>
    insert("suppliers", { company_id, code: `${w.tag}S${++serial}`, legal_name: "Supplier", email: "s@example.test" });
  const container = async (over: Record<string, unknown> = {}) =>
    insert("containers", {
      company_id,
      container_number: `${w.tag}C${++serial}`,
      supplier_id: over.supplier_id ?? (await supplier()),
      import_date: DAY,
      ...over,
    });
  /** Quantity, value and rate at one location as numbers. */
  const balance = async (location: number, stockItem: number) =>
    (
      await w.q<{ quantity: number; value: number; rate: number }>(
        `SELECT quantity::float8 AS quantity, total_value::float8 AS value, average_rate::float8 AS rate
           FROM inventory WHERE company_id = $1 AND location_id = $2 AND stock_item_id = $3`,
        [company_id, location, stockItem]
      )
    )[0];
  return { insert, item, place, account, hold, voucher, adjustment, supplier, container, balance };
}

/**
 * Refuse only the statements whose SQL matches, as a database fault in the
 * middle of a request would. Returns a function that ends the fault.
 */
export function failStatements(
  w: Pick<FactoryWorld, "client">,
  matching: RegExp,
  reason = "The database is not answering"
) {
  const answer = w.client.query.bind(w.client);
  const spy = vi.spyOn(w.client, "query").mockImplementation((...args: unknown[]) => {
    const [first] = args;
    const text = typeof first === "string" ? first : Reflect.get(Object(first), "text");
    if (typeof text === "string" && matching.test(text)) return Promise.reject(new Error(reason));
    return Reflect.apply(answer, w.client, args);
  });
  return () => spy.mockRestore();
}

/** Let another writer act once, right after the first statement whose SQL matches has answered. */
export function afterStatement(w: Pick<FactoryWorld, "client">, matching: RegExp, other: () => Promise<unknown>) {
  const answer = w.client.query.bind(w.client);
  const spy = vi.spyOn(w.client, "query").mockImplementation(async (...args: unknown[]) => {
    const result = await Reflect.apply(answer, w.client, args);
    const [first] = args;
    const text = typeof first === "string" ? first : Reflect.get(Object(first), "text");
    if (typeof text === "string" && matching.test(text)) {
      spy.mockRestore();
      await other();
    }
    return result;
  });
  return () => spy.mockRestore();
}
