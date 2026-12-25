/** Rent payments: a changed month, a foreign account or a closed period posts nothing. */
import { expect, it } from "vitest";

import { db, type DbTransaction } from "../server/db";
import { assertSharedLeaseStillLinked } from "../server/services/rental/ensureAllocationLedgerRows";
import {
  loadKitwePayableLines,
  priceKitwePaymentWithRealizedFx,
} from "../server/services/rental/kitweRentPayableSettlement";
import { postDueScheduledRentalPaymentsDetailed } from "../server/services/rental/rentalDueScheduledPaymentService";
import { deleteRentalPaymentGroup } from "../server/services/rental/rentalPaymentDeletionService";
import { createRentalPaymentGroup } from "../server/services/rental/rentalPaymentPostingService";
import { postGroupCore } from "../server/services/rental/rentalPaymentPostingServicePostGroupCore";
import { rentalPaymentGroupIdentity } from "../server/services/rental/rentalPostingIdentity";
import { withPropertiesRentalTenantNames } from "../server/services/rental/rentalVoucherTenantRead";
import { ledgerOf, voucherOf, type Row } from "./helpers/money99aVoucher";
import { stockRows } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const inTx = <T>(work: (tx: DbTransaction) => Promise<T>) => db.transaction(work);
type World = FactoryWorld & { s: Awaited<ReturnType<typeof stockRows>> };
const erp = <T>(work: (w: World) => Promise<T>, companyType: "erp" | "properties" = "erp") =>
  withFactoryWorld(async (w) => work(Object.assign(w, { s: await stockRows(w) })), { companyType });
const EXPENSE = "Rent Expense - Shops";

async function rented(w: World, module: "ERP" | "PROPERTIES" = "ERP") {
  const own = { company_id: w.companyId, module };
  const cash = await ledgerOf(w, `${w.tag}CASH`, "Cash");
  const unit = await w.s.insert("property_units", {
    ...own,
    unit_number: "U1",
    unit_type: "SHOP",
    location_group: "Main",
  });
  const lease = (tenant_name: string) =>
    w.s.insert("property_contracts", {
      ...own,
      unit_id: unit,
      tenant_name,
      start_date: "2026-01-01",
      rental_amount: 100,
    });
  const contract = await lease("Tenant");
  const month = (number: number, over: Row = {}) =>
    w.s.insert("property_monthly_ledger", {
      ...own,
      contract_id: contract,
      unit_id: unit,
      year: 2026,
      month: number,
      expected_amount: 100,
      ...over,
    });
  const payment = (over: Row = {}) =>
    w.s.insert("property_payments", {
      ...own,
      contract_id: contract,
      unit_id: unit,
      cash_account_id: cash,
      amount: 100,
      payment_date: "2026-03-10",
      for_year: 2026,
      for_month: 3,
      payment_group_id: `${w.tag}G`,
      posting_status: "SCHEDULED",
      ...over,
    });
  const reference = {
    id: contract,
    companyId: w.companyId,
    unitId: unit,
    rentalAmount: "100",
    currency: "USD",
    startDate: "2026-01-01",
  };
  const vouchers = () => w.q("SELECT id FROM vouchers WHERE company_id=$1 AND deleted_at IS NULL", [w.companyId]);
  const shop = { unitNumber: "U1", unitType: "SHOP", locationGroup: "Main" };
  return { cash, unit, contract, lease, month, payment, reference, vouchers, shop };
}

it("a payment request id has a plain form", () => {
  const input = { companyId: 1, module: "ERP" as const, contractId: 2, financialPayload: {} };
  expect(() => rentalPaymentGroupIdentity({ ...input, requestId: "not valid!" })).toThrow(
    "RENTAL_PAYMENT_REQUEST_ID_INVALID"
  );
});

it("a shop rent payment is refused when its cash account or month changed, or its parts do not add up", async () => {
  await erp(async (w) => {
    const home = await rented(w);
    const elsewhere = await w.s.insert("property_monthly_ledger", {
      company_id: w.companyId,
      module: "ERP",
      contract_id: await home.lease("Other"),
      unit_id: home.unit,
      year: 2026,
      month: 3,
      expected_amount: 100,
    });
    const part = (ledgerRowId: number | null, forMonth = 3, chunk = "100") => ({
      forYear: 2026,
      forMonth,
      chunk,
      ledgerRowId,
    });
    const pay = (over: Partial<Parameters<typeof postGroupCore>[1]>) =>
      inTx((tx) =>
        postGroupCore(tx, {
          companyId: w.companyId,
          module: "ERP",
          contract: home.reference,
          unit: home.shop,
          cashAccountId: home.cash,
          allocs: [part(null)],
          totalAmountStr: "100",
          paymentDate: "2026-03-10",
          asOfDate: "2026-03-10",
          currency: "USD",
          exchangeRate: "1",
          narration: "Rent",
          shopExpenseAccountName: EXPENSE,
          incomeAccountName: "Rental Income",
          groupId: `${w.tag}G`,
          ...over,
        })
      );
    await expect(pay({ cashAccountId: 2147483000 })).rejects.toMatchObject({
      status: 409,
      message: "RENTAL_PAYMENT_CASH_ACCOUNT_NOT_AVAILABLE_IN_COMPANY",
    });
    await expect(pay({ allocs: [part(elsewhere)] })).rejects.toThrow("RENTAL_PAYMENT_MONTH_LINK_CHANGED");
    const held = await home.month(2, { paid_amount: 40 });
    await expect(pay({ allocs: [part(held, 2)] })).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining("RENTAL_MONTH_RECOGNITION_REQUIRES_REVIEW"),
    });
    await expect(pay({ allocs: [part(await home.month(3))], totalAmountStr: "150" })).rejects.toMatchObject({
      status: 409,
      message: "RENTAL_PAYMENT_CLASSIFICATION_AMOUNT_MISMATCH",
    });
    expect(await home.vouchers()).toEqual([]);
  });
});

it("a repeated rent payment request answers the first payment, and inherited history is not deleted", async () => {
  await erp(async (w) => {
    const home = await rented(w);
    const request = {
      companyId: w.companyId,
      contractCompanyId: w.companyId,
      module: "ERP" as const,
      contract: home.reference,
      unit: home.shop,
      cashAccountId: home.cash,
      amount: "100",
      paymentDate: "2026-03-10",
      clientDate: "2026-03-10",
      currency: "USD",
      exchangeRate: "1",
      notes: null,
      shopExpenseAccountName: EXPENSE,
      incomeAccountName: "Rental Income",
      clientRequestId: `${w.tag}-request`,
    };
    const first = await createRentalPaymentGroup(request);
    const posted = await home.vouchers();
    const again = await createRentalPaymentGroup(request);
    expect([again.paymentGroupId, again.scheduled, again.payments.length]).toEqual([
      first.paymentGroupId,
      false,
      first.payments.length,
    ]);
    expect(await home.vouchers()).toEqual(posted);

    const inherited = await home.payment({ posting_status: "HISTORICAL", payment_group_id: `${w.tag}H` });
    await expect(
      deleteRentalPaymentGroup({
        companyId: w.companyId,
        module: "ERP",
        paymentId: inherited,
        actor: { userId: w.userId, username: w.username },
      } as object as Parameters<typeof deleteRentalPaymentGroup>[0])
    ).rejects.toMatchObject({ status: 409, message: "Inherited rental history is read-only." });
    expect(await w.q("SELECT id FROM property_payments WHERE id=$1", [inherited])).toHaveLength(1);
  });
});

it("a planned payment in a closed month waits and names the reason", async () => {
  await erp(async (w) => {
    const home = await rented(w);
    await home.payment({ ledger_row_id: await home.month(3) });
    await w.s.insert("fiscal_period_closures", {
      company_id: w.companyId,
      closing_voucher_id: await voucherOf(w, []),
      retained_earnings_account_id: await ledgerOf(w, "RETAINED", "Equity"),
      closed_by_user_id: w.userId,
      period_start_date: "2026-03-01",
      period_end_date: "2026-03-31",
      net_income: "0",
      total_income: "0",
      total_expense: "0",
      status: "CLOSED",
    });
    const before = await home.vouchers();
    const done = await postDueScheduledRentalPaymentsDetailed({
      companyId: w.companyId,
      module: "ERP",
      asOfDate: "2026-04-30",
      shopExpenseAccountName: EXPENSE,
      incomeAccountName: "Rental Income",
      options: {},
    });
    expect(done.skipped).toEqual([
      { paymentGroupId: `${w.tag}G`, paymentDate: "2026-03-10", reason: "PERIOD_CLOSED", closedThrough: null },
    ]);
    expect(await home.vouchers()).toEqual(before);
  });
});

it("a shared rent that was unlinked is not paid, and Kitwe rent needs its booked payable", async () => {
  await erp(async (w) => {
    const lease = { isSharedPayment: true, companyId: 1, contractCompanyId: 13, contract: { id: 2 } } as object;
    await expect(
      inTx((tx) => assertSharedLeaseStillLinked(tx, lease as Parameters<typeof assertSharedLeaseStillLinked>[1]))
    ).rejects.toMatchObject({
      status: 409,
      message: "This rental has been unlinked. Refresh the Shops page before paying.",
    });
    const scope = { companyId: w.companyId, contractId: 1, currency: "ZMW" };
    const allocations = [{ ledgerRowId: 5, amount: "10" }] as object as Parameters<typeof loadKitwePayableLines>[2];
    await expect(inTx((tx) => loadKitwePayableLines(tx, 1, allocations, "Rent", scope))).rejects.toThrow(
      "KITWE_RENT_SETTLEMENT_NO_UNIQUE_PAYABLE"
    );
    await ledgerOf(w, "FX-REALIZED", "Expense", { deleted_at: "2026-01-01" });
    const line = (side: "debit" | "credit", rate: string) => ({
      ledgerAccountId: 1,
      [side]: "100",
      transaction: { currency: "ZMW", amount: "100", rate },
    });
    await expect(
      inTx((tx) => priceKitwePaymentWithRealizedFx(tx, [line("debit", "20"), line("credit", "25")], scope))
    ).rejects.toThrow("KITWE_RENT_SETTLEMENT_FX_ACCOUNT_REQUIRED");
  });
});

it("a rent voucher shows its tenant, unless it paid for two tenants", async () => {
  await erp(async (w) => {
    const home = await rented(w, "PROPERTIES");
    const receipt = async (number: string, contracts: number[]) => {
      const id = await voucherOf(w, [], {
        voucher_number: `RENT-${number}`,
        voucher_type: "Receipt",
        description: "Rent",
      });
      for (const contract_id of contracts)
        await home.payment({
          contract_id,
          voucher_id: id,
          posting_status: "POSTED",
          payment_group_id: `${w.tag}${number}${contract_id}`,
        });
      return { id, voucherNumber: `RENT-${number}`, voucherType: "Receipt", description: "Rent" };
    };
    const one = await receipt("1", [home.contract]);
    const both = await receipt("2", [home.contract, await home.lease("Neighbour")]);
    const [named, plain] = await withPropertiesRentalTenantNames(w.companyId, [one, both]);
    expect([named.description, plain.description]).toEqual([expect.stringContaining("Tenant"), "Rent"]);
  });
});
