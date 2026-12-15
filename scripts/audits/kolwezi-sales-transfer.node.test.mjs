// Run with node --import tsx --test scripts/audits/kolwezi-sales-transfer.node.test.mjs
// Read-only characterization of existing ERP code. No database, writes or network.
import assert from "node:assert/strict";
import test from "node:test";
import { computeBalancesFromEntries, computeStats } from "../../server/services/reports/netProfitExcelSheetsComputeStats.ts";
import { classifyNetPositionAccounts } from "../../server/netPositionHelper.ts";
import { allocateByWeights, cents, lineTotal } from "../../server/services/intercompany/payment-core/tradeRevisionMath.ts";
import { destinationContainerGitPostingLines } from "../../server/services/intercompany/container-trading-import/containerDestinationPosting.ts";
import { parsePoImportSheetRows } from "../../server/routes/import/poImportExcelParser.ts";

const sold = { id: 8, code: "SOLD_STOCK", name: "Sold Stock", accountType: "Expense", subType: "Direct Expense" };
const context = { companyName: "Lubumbashi", companyAccounts: [sold], importChargesIds: new Set() };
const voucher = [
  { supplierId: 42, debitAmount: "100000.00" },
  { ledgerAccountId: sold.id, creditAmount: "100000.00" },
];
const balances = computeBalancesFromEntries(voucher);

test("periodic statement offsets the cost of stock leaving with the Sold Stock credit", () => {
  assert.equal(voucher[0].debitAmount, voucher[1].creditAmount);
  const before = computeStats(context, new Map(), 0, 125000, 125000);
  const after = computeStats(context, balances, 0, 125000, 25000);
  assert.equal(after.directExpTotal, -100000);
  assert.equal(after.purchaseTotal, 0);
  assert.equal(after.totalCOGS, 0);
  assert.equal(after.netProfit, before.netProfit);
});

test("negative controls detect a second cost entry or a missing stock movement", () => {
  const duplicate = computeBalancesFromEntries([...voucher, { ledgerAccountId: sold.id, debitAmount: "100000" }]);
  assert.equal(computeStats(context, duplicate, 0, 125000, 25000).netProfit, -100000);
  assert.equal(computeStats(context, balances, 0, 125000, 125000).netProfit, 100000);
});

test("monthly stock relief offsets only the linked credit and reverses in the appropriate month", () => {
  const linked = voucher.map(row => ({ ...row, salesTransfer: true }));
  const monthly = rows => computeStats(context, computeBalancesFromEntries(rows), 0, 0, 0, true, rows);
  assert.equal(monthly(linked).netProfit, 0);
  assert.equal(monthly(linked).salesTransferRelief, 100000);
  assert.equal(monthly([...linked, { ledgerAccountId: sold.id, debitAmount: "25" }]).netProfit, -25);
  const reversal = [{ ledgerAccountId: sold.id, debitAmount: "100000", salesTransfer: true }];
  assert.equal(monthly(reversal).netProfit, 0);
  assert.equal(monthly(reversal).salesTransferRelief, -100000);
  assert.equal(computeStats(context, balances, 0, 125000, 25000, false, linked).netProfit, 0);
});

test("ledger-stock basis also needs a matching cost release before enabling this flow", () => {
  assert.equal(computeStats(context, balances, 0, 0, 0).netProfit, 100000);
});

test("Sold Stock stays out of balance-sheet totals; model supplier separately as a signed payable", () => {
  const result = classifyNetPositionAccounts([sold], balances);
  assert.equal(result.forUsTotal, 0);
  assert.equal(result.onUsTotal, 0);
  for (const payable of [150000, 100000, 60000]) {
    const remaining = payable - Number(voucher[0].debitAmount);
    const after = 25000 + Math.max(-remaining, 0) - Math.max(remaining, 0);
    assert.equal(after, 125000 - payable);
  }
});

test("destination GIT posts one named supplier credit and rejects a missing mapping", () => {
  const input = { goodsInTransitLedgerAccountId: 11, propertiesSupplierId: 12,
    confirmedLandedCost: "102250.00", sourceCompanyName: "Hassan Trading" };
  const lines = destinationContainerGitPostingLines(input);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].ledgerAccountId, 11);
  assert.equal(lines[0].debit, "102250.00");
  assert.equal(lines[1].supplierId, 12);
  assert.equal(lines[1].credit, lines[0].debit);
  assert.throws(() => destinationContainerGitPostingLines({ ...input, propertiesSupplierId: 0 }), /supplier/);
});

test("three charge stages conserve cents by quantity, including residual cents", () => {
  const weights = [cents(600), cents(400)];
  const split = amount => allocateByWeights(cents(amount), weights).map(x => x.toFixed(2));
  assert.deepEqual(split("1500"), ["900.00", "600.00"]);
  assert.deepEqual(split("750"), ["450.00", "300.00"]);
  assert.deepEqual(split("250"), ["150.00", "100.00"]);
  assert.deepEqual(split("0.01"), ["0.01", "0.00"]);
});

test("three bales worth $10 cannot be represented as three times a rounded $3.33", () => {
  assert.equal(lineTotal("3", "3.33").toFixed(2), "9.99");
  assert.throws(() => lineTotal("3", "3.3333333"), /rate/);
  assert.equal(lineTotal("2", "3.33").plus(lineTotal("1", "3.34")).toFixed(2), "10.00");
});

const row = { PO_Number: "KOL-1", Container_Number: "KOL-1", Supplier_Code: "HT",
  Item_Barcode: "EG-A", Quantity: 2, Rate: 25, Currency: "USD" };
const lookup = { allStockItems: [], getStockItemByCodeOrAlias: async () => ({ id: 99, name: "Mix" }) };
const freight = amount => ({ Container_Number: "KOL-1", Charge_Type: "Freight", Charge_Amount: amount });

test("multi-source rows for the same item preview as one PO with a single charge", async () => {
  const result = await parsePoImportSheetRows([row, { ...row, Quantity: 1, Rate: 30 }, freight(5)], lookup);
  assert.equal(result.ok, true);
  assert.equal(result.preview.length, 1);
  const [po] = result.preview;
  assert.equal(po.posCount, 1);
  assert.equal(po.grandTotal, 85);
  assert.deepEqual(po.items.map(item => item.stockItemId), [99, 99]);
});

test("generic Excel preview accepts negatives so migration must filter before export", async () => {
  const result = await parsePoImportSheetRows([{ ...row, Quantity: -1 }], lookup);
  assert.equal(result.ok, true);
  assert.equal(result.preview[0].itemsTotal, -25);
});

test("repeated freight rows overwrite in preview; consolidate each type before export", async () => {
  const result = await parsePoImportSheetRows([row, freight(2), freight(3)], lookup);
  assert.equal(result.preview[0].grandTotal, 53);
  const consolidated = await parsePoImportSheetRows([row, freight(5)], lookup);
  assert.equal(consolidated.preview[0].grandTotal, 55);
});
