/** Accounts and parent journals when the database refuses one step. Everything is rolled back. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { syncIntercoParentVoucher } from "../server/services/containers/containerHelpers";
import { findOrCreateLedger } from "../server/services/payroll/core/payrollRecords";
import { db } from "../server/db";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

afterEach(() => vi.restoreAllMocks());

/** Refuses the first `times` statements that start with `start`. */
function refuse(w: FactoryWorld, start: string, times: number, error: Error) {
  const answer = w.client.query.bind(w.client);
  let left = times;
  return vi.spyOn(w.client, "query").mockImplementation((...args: unknown[]) => {
    const [first] = args;
    const text =
      typeof first === "string"
        ? first
        : typeof first === "object" && first !== null && "text" in first
          ? String(first.text)
          : "";
    if (left > 0 && text.trimStart().toLowerCase().startsWith(start)) {
      left -= 1;
      return Promise.reject(error);
    }
    return Reflect.apply(answer, w.client, args);
  });
}

describe("the payroll account that is made on first use", () => {
  const accounts = (w: FactoryWorld, name: string) =>
    w.q<{ id: number }>("SELECT id FROM ledger_accounts WHERE company_id=$1 AND name=$2", [w.companyId, name]);

  it("is not made, and the caller is told, when the database fails", () =>
    withFactoryWorld(async (w) => {
      const down = refuse(w, 'insert into "ledger_accounts"', 1, new Error("connection lost"));
      await expect(findOrCreateLedger(w.companyId, "Wages test account", "Expense")).rejects.toThrow();
      down.mockRestore();
      expect(await accounts(w, "Wages test account")).toEqual([]);
    }));
});

describe("the parent company's journal of a purchase", () => {
  it("is reported as not updated when it cannot be read", () =>
    withFactoryWorld(async (w) => {
      const down = refuse(w, "select", 1000, new Error("connection lost"));
      await expect(
        syncIntercoParentVoucher(db, `${w.tag}PO`, "100", `${w.tag}C`, undefined, w.companyId, w.companyId)
      ).rejects.toThrow();
      down.mockRestore();
      expect(await w.q("SELECT id FROM vouchers WHERE company_id=$1", [w.companyId])).toEqual([]);
    }));
});
