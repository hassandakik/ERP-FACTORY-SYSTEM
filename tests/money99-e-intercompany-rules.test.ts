/** Trading between group companies: rules that stop a move before any record is read or written. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { MoneyDecimal } from "../server/lib/money";
import { validateWorkbookSelections } from "../server/services/intercompany/container-trading-workbook/containerTradingWorkbook";
import { planDestinationStockMapping } from "../server/services/intercompany/destinationStockMapping";
import { originalFreightIdentity } from "../server/services/intercompany/historicalFreightAccount";
import {
  historicalPostingTargets,
  postHistoricalFreightTx,
} from "../server/services/intercompany/historical-linked-trade-edit/historicalPoCostAdjustmentPosting";
import { productionOtwTarget } from "../server/services/intercompany/historical-receipt/propertiesProductionCutoverApproval";
import { bookedLinkedLocalCharges } from "../server/services/intercompany/linked-offload-read-model/linkedOffloadChargeDisplay";
import { auditDigest } from "../server/services/intercompany/payment-core/cutoverAuditCore";
import {
  oldestAvailableCredits,
  paymentHistoricalRate,
} from "../server/services/intercompany/payment-core/paymentMoney";
import { technicalProfitNettingLines } from "../server/services/intercompany/payment-core/technicalProfitNetting";
import {
  allocateByWeights,
  exactNonnegativeRate,
} from "../server/services/intercompany/payment-core/tradeRevisionMath";
import { isDuplicateTransferReference } from "../server/services/intercompany/transferReferenceConflict";
import { verifyLinkedReceiptCorrectionStock } from "../server/services/intercompany/verifyLinkedReceiptCorrectionStock";

afterEach(() => vi.unstubAllEnvs());

const usd = (value: string) => new MoneyDecimal(value);

describe("matching goods of a linked container", () => {
  type Input = Parameters<typeof planDestinationStockMapping>[0];
  const item = (id: number, companyId: number, code: string, name: string, stockGroupId: number | null = null) => ({
    ...{ id, companyId, code, name, stockGroupId },
    ...{ uom: "BL", active: true, deletedAt: null },
  });
  const line = (rowNum: number, barcode: string, destinationCompanyId = 8) => ({
    ...{ containerNumber: "CONT1", rowNum, barcode, destinationCompanyId, itemName: "" },
  });
  const plan = (over: Partial<Input>) => () =>
    planDestinationStockMapping({
      ...{ sourceCompanyId: 13, allowedDestinationIds: [8, 19], items: [], aliases: [], lines: [] },
      ...over,
    });
  const trusted = item(25, 8, "EG100", "3AP Football", 100);

  it("refuses an article without a name, and two source codes that would become one new code", () => {
    expect(plan({ items: [item(1, 13, "A", " ")], lines: [line(1, "A")] })).toThrow("CONT1 row 1");
    const aliases = [
      { companyId: 13, stockItemId: 1, aliasCode: "X1" },
      { companyId: 13, stockItemId: 2, aliasCode: "X2" },
    ];
    const items = [item(1, 13, "abc", "Shirts"), item(2, 13, "ABC ", "Shoes")];
    expect(plan({ items, aliases, lines: [line(1, "X1"), line(2, "X2")] })).toThrow(
      "another row would create ERP code ABC"
    );
  });

  it("does not use an article planned for one destination in another destination", () => {
    const input = { items: [trusted], kinshasaEurogulfStockGroupId: 100 };
    expect(plan({ ...input, lines: [line(1, "EG100"), line(2, "EG100", 19)] })).toThrow("(barcode EG100)");
    const other = item(26, 8, "EG200", "3AP Shoes", 100);
    const aliases = [
      { companyId: 8, stockItemId: 25, aliasCode: "EG201" },
      { companyId: 8, stockItemId: 26, aliasCode: "EG202" },
    ];
    expect(
      plan({ ...input, items: [trusted, other], aliases, lines: [line(1, "EG201"), line(2, "EG202")] })().creations
    ).toEqual([]);
  });
});

describe("amounts and rates", () => {
  it.each<[string, () => unknown, string]>([
    ["a rate with eleven decimals", () => paymentHistoricalRate("USD", "1.12345678901"), "at most 10 decimals"],
    ["a purchase rate beyond the column", () => exactNonnegativeRate("10000000000"), "PO rate must be non-negative"],
    ["a negative charge", () => allocateByWeights(usd("-1"), [usd("1")]), "non-negative USD amount in cents"],
    ["one account for sales and cost", () => technicalProfitNettingLines(5, 5, "1"), "must be distinct valid"],
    [
      "a credit that is overdrawn",
      () =>
        oldestAvailableCredits(
          [{ id: 1, available: usd("-1") }] as object as Parameters<typeof oldestAvailableCredits>[0],
          usd("5")
        ),
      "Unreconciled payment credit balance",
    ],
  ])("refuses %s", (_name, work, message) => {
    expect(work).toThrow(message);
  });

  it("a workbook line whose price does not multiply out names the row", () => {
    const row = { rowNum: 7, quantity: 2, rate: 3, lineTotal: 5, currency: "USD", poNumber: "P", itemName: "Shirts" };
    const selection = { containerNumber: "CONT1", relationshipId: 1, chargesConfirmed: true };
    const preview = { containers: [{ containerNumber: "CONT1", items: [row] }] };
    const input = { externalSupplierId: 1, importDate: "2026-06-01", selections: [selection] };
    expect(() =>
      validateWorkbookSelections(preview as object as Parameters<typeof validateWorkbookSelections>[0], input)
    ).toThrow("invalid quantity, rate or extended price on Excel row 7");
  });
});

describe("evidence of an earlier posting", () => {
  it("freight evidence that was altered, or names no creditor, is not used", () => {
    const manifest = (freightParentAccountId: number | null) => ({
      version: "historical-po-source-manifest-v2",
      container: { id: 5 },
      originalPo: { id: 1, companyId: 2, freightPaidBy: "parent", freight: "10.00", freightParentAccountId },
      periodicEvidence: { mode: "legacy-periodic", freightAccountId: 9, freightCredit: "10.00" },
    });
    const read = (id: number | null, digest = auditDigest(manifest(id))) =>
      originalFreightIdentity({ tradeId: 3, manifest: manifest(id), manifestDigest: digest }, 3, 5);
    expect(read(9)).toMatchObject({ payer: "parent", originalAccountId: 9, originalFreight: "10.00" });
    expect(() => read(9, "other")).toThrow("Original historical freight evidence is invalid");
    expect(() => read(8)).toThrow("Original freight creditor must be reviewed before editing");
  });

  it("a cost revision needs every account, and a verified freight creditor", async () => {
    type Data = Parameters<typeof historicalPostingTargets>[0];
    const data = { policy: { sourcePurchaseAccountId: 1 }, trade: { id: 1, sourceCompanyId: 2 } } as object as Data;
    expect(() => historicalPostingTargets(data)).toThrow("Verified historical posting targets required");
    const post = vi.fn();
    const plan = { freight: { successorAccountId: null }, evidence: { version: 2 } } as object;
    await expect(
      postHistoricalFreightTx(
        {} as Parameters<typeof postHistoricalFreightTx>[0],
        data,
        plan as Parameters<typeof postHistoricalFreightTx>[2],
        post,
        { purchase: 1, freightDelta: usd("5") }
      )
    ).rejects.toThrow("Verified migrated freight creditor required");
    expect(post).not.toHaveBeenCalled();
  });

  it("receipt stock evidence is one complete record per article", () => {
    const check = (evidence: unknown[]) => () =>
      verifyLinkedReceiptCorrectionStock({
        ...{ evidenceVersion: "linked-receipt-stock-v1", evidence, rows: evidence.map(() => ({})) },
      } as object as Parameters<typeof verifyLinkedReceiptCorrectionStock>[0]);
    const image = { stockItemId: 1, existedBefore: false, before: {}, after: {}, digest: "d" };
    expect(check([null])).toThrow("Invalid linked receipt stock evidence");
    expect(check([image, image])).toThrow("Invalid or duplicated linked receipt stock evidence");
  });

  it("local charges are shown only when each is well formed and they add up", () => {
    const duty = { kind: "duties", amount: "10.00", description: "Duty" };
    expect(bookedLinkedLocalCharges([duty], "10.00")).toEqual([duty]);
    expect(bookedLinkedLocalCharges([{ ...duty, kind: "gift" }], "10.00")).toBeNull();
    expect(bookedLinkedLocalCharges([duty], "11.00")).toBeNull();
  });

  it("a database address that cannot be read is not production", () => {
    const env = { NODE_ENV: "production", DATABASE_URL: "not an address" };
    expect(productionOtwTarget(env)).toBeNull();
  });

  it("only the transfer reference constraint means a repeated transfer", () => {
    const nested = (depth: number): object => (depth ? { cause: nested(depth - 1) } : { code: "23505" });
    expect(isDuplicateTransferReference(nested(9))).toBe(false);
  });
});
