import { describe, expect, it } from "vitest";
import {
  checkIdempotentSale,
  resolvePaymentAccount,
  resolvePosEnforcedCashAccount,
  validateLocationAccess,
  validateStockItemsExist,
} from "../server/services/pos/validateSaleRequest";
import { rowInserter } from "./helpers/insertRow";
import { withReportWorld } from "./helpers/reportCaseWorld";

const refusal = (status: number, message: string) => ({
  error: { status, body: { message: expect.stringContaining(message) } },
});

describe("which account a POS sale is paid into", () => {
  it("accepts only fitting accounts of the same company", async () => {
    await withReportWorld(async (w) => {
      const insert = rowInserter(w.one);
      const other = await w.otherCompany();
      const cash = await w.ledger("Till", "Cash");
      const customer = await w.ledger("Ali", "Asset");
      const rent = await w.ledger("Rent", "Expense");
      const foreignCash = await w.ledger("Foreign till", "Cash", { companyId: other });
      const foreignCustomer = await w.ledger("Foreign", "Asset", { companyId: other });
      const bank = await insert("bank_accounts", {
        id: 1_900_000_001,
        company_id: w.companyId,
        code: `${w.tag}B`,
        name: "Bank",
        account_number: "1",
        bank_name: "Bank",
        currency: "USD",
      });
      const resolve = (over: object) =>
        resolvePaymentAccount({
          isCreditSale: false,
          paymentAccountId: null,
          cashAccountId: null,
          posEnforcedCashAccountId: null,
          companyId: w.companyId,
          ...over,
        });

      expect(await resolve({ isCreditSale: true })).toEqual(refusal(400, "Customer account is required"));
      expect(await resolve({ isCreditSale: true, paymentAccountId: foreignCustomer })).toEqual(
        refusal(400, "Invalid customer account")
      );
      expect(await resolve({ isCreditSale: true, paymentAccountId: rent })).toEqual(
        refusal(400, "Invalid customer account type: Expense")
      );
      expect(await resolve({ isCreditSale: true, paymentAccountId: customer })).toMatchObject({
        accountType: "credit",
        accountId: customer,
        customerAccount: { name: "Ali" },
      });

      expect(await resolve({ posEnforcedCashAccountId: cash, paymentAccountId: rent })).toEqual({
        accountType: "cash",
        accountId: cash,
        customerAccount: null,
      });
      expect(await resolve({ cashAccountId: foreignCash })).toEqual(
        refusal(400, "Invalid cash account - account not found")
      );
      expect(await resolve({ cashAccountId: rent })).toEqual(refusal(400, "Invalid cash account type: Expense"));
      expect(await resolve({ cashAccountId: cash })).toMatchObject({ accountType: "cash", accountId: cash });

      expect(await resolve({})).toEqual(refusal(400, "Payment account is required"));
      expect(await resolve({ paymentAccountId: cash })).toMatchObject({ accountType: "cash", accountId: cash });
      expect(await resolve({ paymentAccountId: customer })).toEqual(refusal(400, "can only be used for credit sales"));
      expect(await resolve({ paymentAccountId: rent })).toEqual(refusal(400, "Invalid payment account type: Expense"));
      expect(await resolve({ paymentAccountId: bank })).toMatchObject({ accountType: "bank", accountId: bank });
      expect(await resolve({ paymentAccountId: bank, companyId: other })).toEqual(
        refusal(400, "Invalid payment account ID")
      );
    });
  });

  it("uses the till assigned to the user and location, and the old session till only without any assignment", async () => {
    await withReportWorld(async (w) => {
      const insert = rowInserter(w.one);
      const cash = await w.ledger("Till", "Cash");
      const resolve = (over: object = {}) =>
        resolvePosEnforcedCashAccount({
          isPOSUser: true,
          isCreditSale: false,
          locationId: w.locationId,
          userId: w.userId,
          companyId: w.companyId,
          sessionCashAccountId: 77,
          ...over,
        });
      expect(await resolve({ isPOSUser: false })).toEqual({ posEnforcedCashAccountId: null });
      expect(await resolve({ isCreditSale: true })).toEqual({ posEnforcedCashAccountId: null });
      expect(await resolve({ locationId: null })).toEqual(refusal(400, "Location is required for POS sales"));
      expect(await resolve()).toEqual({ posEnforcedCashAccountId: 77 });
      expect(await resolve({ sessionCashAccountId: null })).toEqual(refusal(400, "No cash account assigned"));
      await insert("user_location_cash_accounts", {
        user_id: w.userId,
        company_id: w.companyId,
        location_id: w.locationId,
        cash_account_id: cash,
      });
      expect(await resolve({ locationId: String(w.locationId) })).toEqual({ posEnforcedCashAccountId: cash });
      expect(await resolve({ locationId: 2_000_000_000 })).toEqual(refusal(400, "No cash account assigned"));
    });
  });
});

describe("the place, items and repeat of a POS sale", () => {
  it("lets a POS user sell only at an assigned location of the company", async () => {
    await withReportWorld(async (w) => {
      const insert = rowInserter(w.one);
      const other = await w.otherCompany();
      const foreign = await insert("locations", { company_id: other, code: `${w.tag}F`, name: "Foreign" });
      const check = (locationId: number, isPOSUser = true) =>
        validateLocationAccess({
          locationId,
          parsedLocationId: locationId,
          companyId: w.companyId,
          isPOSUser,
          userId: w.userId,
        });
      expect(await check(2_000_000_000)).toEqual(refusal(404, "Location not found"));
      expect(await check(foreign)).toEqual(refusal(403, "does not belong to the current company"));
      expect(await check(w.locationId)).toEqual(refusal(403, "not allowed to sell from this location"));
      expect(await check(w.locationId, false)).toMatchObject({ location: { name: "Yard" } });
      await insert("user_locations", { user_id: w.userId, location_id: w.locationId, company_id: w.companyId });
      expect(await check(w.locationId)).toMatchObject({ location: { id: w.locationId } });
    });
  });

  it("names an unknown or deleted item", async () => {
    await withReportWorld(async (w) => {
      const insert = rowInserter(w.one);
      const item = await insert("stock_items", {
        company_id: w.companyId,
        code: `${w.tag}I`,
        name: "Shirts",
        uom: "KG",
      });
      const check = (stockItemId: number) =>
        validateStockItemsExist(w.companyId, [
          { stockItemId, quantity: "1", rate: "2" } as Parameters<typeof validateStockItemsExist>[1][number],
        ]);
      expect(await check(item)).toBeNull();
      expect(await check(2_000_000_000)).toMatchObject({
        error: { status: 400, body: { code: "ITEM_NOT_FOUND", invalidItemId: 2_000_000_000 } },
      });
      await w.q("UPDATE stock_items SET deleted_at = now(), active = false WHERE id = $1", [item]);
      expect(await check(item)).toMatchObject({
        error: { status: 400, body: { code: "ITEM_DELETED", invalidItemId: item } },
      });
    });
  });

  it("answers a repeated sale with the saved one", async () => {
    await withReportWorld(async (w) => {
      const sale = await w.voucher("Sales", "2026-01-10", { total: 20 });
      await w.q("UPDATE vouchers SET client_sale_id = 'abc-1' WHERE id = $1", [sale]);
      expect(await checkIdempotentSale(w.companyId, undefined)).toBeNull();
      expect(await checkIdempotentSale(w.companyId, "abc-2")).toBeNull();
      expect(await checkIdempotentSale(w.companyId, "abc-1")).toMatchObject({
        status: 200,
        body: { voucher: { id: sale }, location: null, items: [], grandTotal: "20.00", _idempotent: true },
      });
      await w.q("UPDATE vouchers SET location_id = $1 WHERE id = $2", [w.locationId, sale]);
      expect(await checkIdempotentSale(w.companyId, "abc-1")).toMatchObject({ body: { location: { name: "Yard" } } });
    });
  });
});
