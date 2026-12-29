import { expect, it } from "vitest";
import { defined } from "@shared/defined";
import {
  qualifyPartialReturnReplay,
  type Diagnostic,
} from "../server/services/intercompany/partialReturnReplayQualification";

const leg = (
  voucherId: number,
  companyId: number,
  ledgerAccountId: number,
  debit: string,
  credit: string,
  total: string
) => ({
  voucherId,
  companyId,
  ledgerAccountId,
  debit,
  credit,
  total,
  optional: false,
  deletedAt: null,
  reversalOf: null,
});
const movement = (id: number, movementKind: string, sourceType: string, sourceId: string, quantityDelta: string) => ({
  id,
  movementKind,
  sourceType,
  sourceId,
  quantityDelta,
  reversalOfMovementId: null,
});
function fixture(): Diagnostic {
  return {
    companyIds: [1, 2],
    partial: {
      revisionId: 9,
      totalCredit: "25.00",
      inventoryRelief: "30.00",
      rows: [{ receiptItemId: 11, stockItemId: 3, quantity: "1.000", inventoryRelief: "30.00" }],
    },
    plan: {
      original: [{ stockItemId: 3, quantity: "4.000", value: "100.00" }],
      amended: [{ stockItemId: 3, quantity: "3.000", value: "75.00" }],
    },
    stock: [
      {
        item: { id: 11, stockItemId: 3, canonicalMovementId: 1, quantity: "4.000", valueMoved: "100.00" },
        image: { before: { quantity: "1.000", totalValue: "50.00" } },
        current: { quantity: "3.000", totalValue: "90.00" },
        movements: [
          movement(1, "receipt", "intercompany-destination-receipt", "7", "4.000"),
          movement(2, "issue", "pos-sale", "10", "-1.000"),
          movement(3, "issue", "linked-receipt-partial-return", "9", "-1.000"),
        ],
        values: [
          { sourceType: "linked-receipt-partial-return", sourceId: "9", quantityDelta: "-1.000", valueDelta: "-30.00" },
        ],
      },
    ],
    financial: {
      originalIds: [15],
      sales: [
        {
          id: 22,
          voucherId: 10,
          stockItemId: 3,
          quantity: "1.000",
          valueMoved: "30.00",
          totalCost: "30.00",
          totalSales: "60.00",
        },
      ],
      cogs: [{ voucherId: 20, saleId: "10" }],
      ledger: [
        leg(15, 2, 100, "100.00", "0.00", "100.00"),
        leg(15, 2, 101, "0.00", "100.00", "100.00"),
        leg(20, 2, 102, "30.00", "0.00", "30.00"),
        leg(20, 2, 100, "0.00", "30.00", "30.00"),
      ],
    },
  } as Diagnostic;
}
it("qualifies exact source movement, current inventory and sale COGS proof", () => {
  expect(qualifyPartialReturnReplay(fixture())).toMatchObject({
    status: "stock-and-cogs-proven",
    applyAvailable: false,
    inventoryDelta: "3.75",
    cogsDelta: "1.25",
    removedReturnVariance: "5.00",
  });
});
it("refuses an unproven sale COGS journal", () => {
  const data = fixture();
  data.financial.cogs = [];
  expect(() => qualifyPartialReturnReplay(data)).toThrow("SALE_COGS_POSTING_MISSING");
});
it("refuses an unrelated issue instead of guessing its effect", () => {
  const data = fixture();
  data.stock[0].movements[1].sourceType = "stock-transfer";
  expect(() => qualifyPartialReturnReplay(data)).toThrow("UNSUPPORTED_DOWNSTREAM_MOVEMENT");
});
it("refuses mismatch between source return and exact dated value movement", () => {
  const data = fixture();
  data.stock[0].values[0].valueDelta = "-29.99";
  expect(() => qualifyPartialReturnReplay(data)).toThrow("RETURN_VALUE_EVIDENCE_MISMATCH");
});
it("refuses a current stock discrepancy", () => {
  const data = fixture();
  defined(data.stock[0].current, "current stock").totalValue = "89.00";
  expect(() => qualifyPartialReturnReplay(data)).toThrow("UNRECONCILED_CURRENT_STOCK");
});

it("qualifies periodic POS sales without creating a COGS journal when revenue voucher balances", () => {
  const d = fixture();
  d.financial.cogs = [];
  d.financial.ledger = d.financial.ledger.filter((row) => row.voucherId !== 20);
  d.financial.ledger.push(
    leg(10, 2, 200, "60.00", "0.00", "60.00") as (typeof d.financial.ledger)[number],
    leg(10, 2, 201, "0.00", "60.00", "60.00") as (typeof d.financial.ledger)[number]
  );
  expect(qualifyPartialReturnReplay(d, "periodic")).toMatchObject({
    inventoryDelta: "3.75",
    cogsDelta: "1.25",
    applyAvailable: false,
  });
});
