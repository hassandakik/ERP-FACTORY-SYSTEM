import { expect, it } from "vitest";
import { planContainerOffloadChargeJournals as plan } from "../server/services/hmdConnector/containerOffloadChargePlan";
type Args = Parameters<typeof plan>;
const request: Args[2] = {
  containerId: 3,
  locationId: 1,
  businessDate: "2026-01-01",
  currency: "USD",
  duties: "12",
  dutiesAccountId: 1,
  transportFees: "7",
  transportAccountId: 2,
  officeCharges: "1",
  officeCashAccountId: 1,
  officeChargesAccountId: 3,
  transferCharges: "10",
  additionalCharges: [{ amount: "4.53", description: "handling", accountId: 4 }],
  reason: "Verify landed charges",
};
const prepared = { container: { id: 3, containerNumber: "C", companyId: 1 } } as Args[1];
const funds = ["Cash", "Bank", "Asset", "Current Liability"].map((accountType, i) => ({
  id: i + 1,
  accountType,
  active: true,
}));
const codes = [
  "IMPORT_CHARGES",
  "DUTIES",
  "TRANSPORT",
  "TRANSFER_CHARGES",
  "TRANSFER_PAYABLE",
  "ADDITIONAL_CHARGES",
].map((code, i) => ({
  code,
  id: i + 10,
  accountType: code === "TRANSFER_PAYABLE" ? "Liability" : "Direct Expense",
  active: true,
}));
function review(accounts = funds, automatic = codes, input = request) {
  const results = [accounts, automatic];
  const select: () => object = () => ({ from: () => ({ where: () => results.shift() }) });
  return plan({ select } as Args[0], prepared, input);
}
it("names each journal and its exact balancing account before approval", async () => {
  const rows = await review();
  expect(rows).toEqual(
    [
      ["DUTY-C-3", 11, 1, "12.00"],
      ["TRANS-C-3", 12, 2, "7.00"],
      ["OFFICE-C-3", 3, 1, "1.00"],
      ["XFER-C-3", 13, 14, "10.00"],
      ["CHG-C-3-0", 15, 4, "4.53"],
    ].flatMap(([voucherKey, debit, credit, amount]) => [
      { voucherKey, accountId: debit, amount, side: "debit" },
      { voucherKey, accountId: credit, amount, side: "credit" },
    ])
  );
});
it.each(funds)("blocks missing, inactive or expense-only funding account $id", async (row) => {
  for (const patch of [{ active: false }, { accountType: "Direct Expense" }])
    await expect(review(funds.map((r) => (r === row ? { ...r, ...patch } : r)))).resolves.toBeNull();
  await expect(review(funds.filter((r) => r !== row))).resolves.toBeNull();
});
it.each(codes)("does not silently substitute a misclassified $code", async (row) => {
  const accountType = row.accountType === "Liability" ? "Direct Expense" : "Bank";
  await expect(
    review(
      funds,
      codes.map((r) => (r === row ? { ...r, accountType } : r))
    )
  ).resolves.toBeNull();
  await expect(
    review(
      funds,
      codes.filter((r) => r !== row)
    )
  ).resolves.toBeNull();
});
it("handles an offload with no manual charges", async () => {
  const empty: Args[2] = {
    containerId: 3,
    locationId: 1,
    businessDate: request.businessDate,
    currency: "USD",
    reason: request.reason,
    duties: "0",
    transportFees: "0",
    officeCharges: "0",
    transferCharges: "0",
    additionalCharges: [],
  };
  await expect(review([], [codes[0]], empty)).resolves.toEqual([]);
});
