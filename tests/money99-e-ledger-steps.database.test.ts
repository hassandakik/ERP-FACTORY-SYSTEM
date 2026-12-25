/** Ledger repairs and conversions: a repeated, unbalanced or empty step posts nothing. */
import { expect, it } from "vitest";

import { db, type DbTransaction } from "../server/db";
import { MoneyDecimal } from "../server/lib/money";
import { recordFreightStatementHandoverTx } from "../server/services/accounting/accountMigration/statementHandoverFreight";
import { planGoldenCoastPhase10Settlement } from "../server/services/accounting/golden-coast-sales-cash-settlement/goldenCoastSalesCashSettlementHelpers";
import { applyOpeningInventoryJournal } from "../server/services/accounting/perpetualInventory/openingJournal";
import { stockInOffloadLinesTx } from "../server/services/accounting/perpetualInventory/stockReceiptsSyncPurchaseOrderGitTxLines";
import { postZambiaCashTransfer } from "../server/services/accounting/zambia/zambiaCashTransferService";
import { whileChanging } from "./helpers/money99aRoute";
import { stockRows } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const inTx = <T>(work: (tx: DbTransaction) => Promise<T>) => db.transaction(work);
type World = FactoryWorld & { s: Awaited<ReturnType<typeof stockRows>> };
const erp = <T>(work: (w: World) => Promise<T>) =>
  withFactoryWorld(async (w) => work(Object.assign(w, { s: await stockRows(w) })), { companyType: "erp" });

it("a Golden Coast payable is read to at most six decimals", () => {
  const settlement = { amountUsd: "10", transferFeeUsd: "0" } as Parameters<
    typeof planGoldenCoastPhase10Settlement
  >[0]["settlement"];
  const plan = (gcSalesCashDebitBalanceUsd: string) =>
    planGoldenCoastPhase10Settlement({ settlement, gcSalesCashDebitBalanceUsd });
  expect(plan("-25.000000").gcSalesCashPayableBeforeUsd).toBe("25.00");
  expect(() => plan("-25.0000001")).toThrow("gcSalesCashDebitBalanceUsd has unsupported precision");
});

it("a freight creditor is handed over once, and only when each trade follows it", async () => {
  await erp(async (w) => {
    const hand = (tradeIds: number[]) =>
      inTx((tx) =>
        recordFreightStatementHandoverTx(tx, {
          handoverId: 1,
          successorAccountId: 2,
          reviewDigest: "d",
          actorUserId: w.userId,
          pairs: [],
          data: {
            original: { id: 77, code: "F", accountType: "Liability" },
            sourceCompanyId: w.companyId,
            destinationCompanyId: w.companyId,
            freight: { tradeIds, legacyPoCount: 0 },
            handoverDate: "2026-06-01",
            historyDigest: "h",
          },
        } as object as Parameters<typeof recordFreightStatementHandoverTx>[1])
      );
    await expect(hand([2147483000])).rejects.toThrow(
      "Converted trade #2147483000 does not resolve to the successor freight account."
    );
    const events = () => w.q("SELECT id FROM intercompany_audit_events WHERE source_company_id=$1", [w.companyId]);
    expect(await events()).toEqual([]);
    await hand([]);
    await expect(hand([])).rejects.toThrow("it must not be handed over again");
    expect(await events()).toHaveLength(1);
  });
});

it("an inventory cut-over another user applied first is not applied twice", async () => {
  await erp(async (w) => {
    const first: [string, unknown[]] = [
      "INSERT INTO gl_inventory_cutovers(company_id,effective_from,opening_plan,applied_by) VALUES($1,'2026-06-01','{}','other')",
      [w.companyId],
    ];
    await expect(
      whileChanging(w, /INSERT INTO gl_inventory_cutovers/, first, () =>
        applyOpeningInventoryJournal(w.companyId, "2026-06-01", "me", { postingReady: true, today: "2026-06-15" })
      )
    ).rejects.toMatchObject({ code: "ALREADY_APPLIED" });
  });
});

it("an offload that received no value books no stock line", async () => {
  await erp(async (w) => {
    const offload = { id: 5, location_id: w.locationId, offload_date: "2026-06-10", total_bales: "10" };
    const zero = new MoneyDecimal(0);
    const lines = await inTx((tx) =>
      stockInOffloadLinesTx(
        tx,
        w.companyId,
        [{ offload, date: "2026-06-10" }],
        new Map(),
        zero,
        new MoneyDecimal(10),
        []
      )
    );
    expect(lines).toEqual([{ offload, date: "2026-06-10", lines: [] }]);
  });
});

it("a kwacha transfer whose cents cannot balance in dollars is refused", async () => {
  await erp(async (w) => {
    await w.q("UPDATE companies SET base_currency='USD', display_currency='ZMW' WHERE id=$1", [w.companyId]);
    await w.s.insert("exchange_rates", {
      company_id: w.companyId,
      from_currency: "USD",
      to_currency: "ZMW",
      rate: "0.3",
      effective_date: "2026-01-01",
    });
    const transfer = {
      from: { kind: "ledger", id: 1 },
      to: { kind: "ledger", id: 2 },
      fromCurrency: "USD",
      toCurrency: "ZMW",
      amount: "0.05",
      rate: "0.3",
      transferDate: "2026-06-01",
      clientRequestId: `${w.tag}-transfer`,
    };
    await expect(
      postZambiaCashTransfer(transfer, w.companyId, { userId: w.userId, username: w.username })
    ).rejects.toThrow("Converted amounts cannot be balanced at USD cent precision; adjust the source amount.");
  });
});
