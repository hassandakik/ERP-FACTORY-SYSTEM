/** Stock value and the ledger stay together: the daily factory journal, a deleted transfer, a linked receipt's journals. */
import { and, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

import { intercompanyDestinationReceipts } from "@shared/schema";
import { db } from "../server/db";
import { utcToday } from "../server/lib/dateUtils";
import {
  factoryStockJournalNumber,
  runFactoryStockJournals,
} from "../server/services/accounting/perpetualInventory/factoryStockJournal";
import { reverseVoucherStockTx } from "../server/services/inventory/voucher-stock-reversal/voucherStockReversal";
import { verifyLinkedReceiptJournalsTx } from "../server/services/intercompany/verifyLinkedReceiptJournals";
import { closeBooks } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { asStoredEvidence, ledgerOf, postedAs, voucherOf, type Row } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("the evening factory stock journal", () => {
  /** A company under perpetual inventory that received raw material worth 1,250.00 with no import vouchers. */
  async function receivedContainer(w: FactoryWorld) {
    const insert = rowInserter(w.one);
    const today = utcToday();
    await w.q(
      `INSERT INTO gl_inventory_cutovers (company_id, effective_from, applied_at, opening_plan, applied_by)
       VALUES ($1, $2, NOW() - INTERVAL '1 day', '{}'::jsonb, 'test')`,
      [w.companyId, today]
    );
    const container = await insert("factory_containers", {
      company_id: w.companyId,
      container_number: `${w.tag}CN`,
    });
    await insert("factory_container_receipts", {
      company_id: w.companyId,
      container_id: container,
      received_kg: "1000",
      cumulative_received_kg: "1000",
      receipt_date: today,
      receipt_value_usd: "1250",
    });
    return today;
  }
  const own = async (w: FactoryWorld, date: string) =>
    (await runFactoryStockJournals(date)).filter((result) => result.companyId === w.companyId);

  it("credits a receipt whose container has no import vouchers to Factory Import Cost", async () => {
    await withFactoryWorld(async (w) => {
      const today = await receivedContainer(w);
      const [result] = await own(w, today);
      expect(result).toMatchObject({ received: "1250.00", variance: "1250.00" });
      const lines = await w.q(
        `SELECT la.code, ve.debit_amount::float AS debit, ve.credit_amount::float AS credit
           FROM vouchers v JOIN voucher_entries ve ON ve.voucher_id = v.id
           JOIN ledger_accounts la ON la.id = ve.ledger_account_id
          WHERE v.company_id = $1 AND v.voucher_number = $2 ORDER BY la.code`,
        [w.companyId, factoryStockJournalNumber(w.companyId, today)]
      );
      expect(lines).toEqual([
        { code: "FACTORY_IMPORT_COST", debit: 0, credit: 1250 },
        { code: "PRODUCTION_VARIANCE", debit: 1250, credit: 0 },
      ]);
    });
  });

  it("posts nothing into a closed period and reports it, and one failing company does not stop the run", async () => {
    await withFactoryWorld(async (w) => {
      const today = await receivedContainer(w);
      const journals = () =>
        w.q("SELECT id FROM vouchers WHERE company_id = $1 AND voucher_number LIKE 'GL-FACTORY-STOCK-%'", [
          w.companyId,
        ]);
      const send = w.client.query.bind(w.client);
      const failing = (message: string) =>
        vi.spyOn(w.client, "query").mockImplementation((...args: unknown[]) => {
          const text = typeof args[0] === "string" ? args[0] : Reflect.get(Object(args[0]), "text");
          return String(text).includes("gl_factory_stock_journal")
            ? Promise.reject(new Error(message))
            : Reflect.apply(send, w.client, args);
        });
      const guarded = failing("ACCOUNTING_PERIOD_CLOSED");
      const refusedByGuard = await own(w, today);
      guarded.mockRestore();
      const broken = failing("deadlock detected");
      const failed = await own(w, today);
      broken.mockRestore();
      expect(failed).toEqual([]);
      expect(refusedByGuard).toMatchObject([{ skipped: "period-closed", voucherId: null, closedThrough: null }]);
      await closeBooks(w, today);
      expect(await own(w, today)).toMatchObject([{ skipped: "period-closed", voucherId: null, closedThrough: today }]);
      expect(await journals()).toEqual([]);
    });
  });
});

describe("deleting a posted stock transfer", () => {
  async function transfer(w: FactoryWorld, over: Row = {}) {
    const insert = rowInserter(w.one);
    const shop = await insert("locations", { company_id: w.companyId, code: `${w.tag}S`, name: "Shop" });
    const item = await insert("stock_items", { company_id: w.companyId, code: `${w.tag}I`, name: "Bale", uom: "PCS" });
    const stock = (location: number, quantity: string, value: string) =>
      insert("inventory", {
        company_id: w.companyId,
        location_id: location,
        stock_item_id: item,
        quantity,
        average_rate: String(Number(value) / Number(quantity)),
        total_value: value,
      });
    await stock(w.locationId, "6", "60.00");
    await stock(shop, "5", "56.00");
    const voucherId = await insert("vouchers", {
      company_id: w.companyId,
      voucher_number: `${w.tag}ST`,
      voucher_type: "Stock Transfer",
      voucher_date: "2026-06-15",
      total_amount: "40.00",
    });
    const header = await insert("stock_transfer_vouchers", {
      voucher_id: voucherId,
      source_location_id: w.locationId,
      destination_location_id: shop,
      inventory_applied: true,
      ...over,
    });
    await insert("stock_transfer_items", {
      transfer_id: header,
      stock_item_id: item,
      quantity: "4",
      rate: "10",
      total_amount: "40.00",
      value_moved: "40.00",
    });
    const reverse = () =>
      db.transaction((tx) =>
        reverseVoucherStockTx(tx, {
          companyId: w.companyId,
          voucher: {
            id: voucherId,
            voucherType: "Stock Transfer",
            voucherNumber: `${w.tag}ST`,
            optional: false,
            locationId: null,
          },
          occurredAt: "2026-06-16",
          sourcePrefix: "voucher_delete",
          keyPrefix: "voucher-delete",
        })
      );
    const held = async () =>
      Object.fromEntries(
        (
          await w.q<{ location_id: number; stock: string }>(
            `SELECT location_id, quantity::float || ' for ' || total_value::float AS stock FROM inventory WHERE company_id = $1`,
            [w.companyId]
          )
        ).map((row) => [row.location_id === shop ? "shop" : "yard", row.stock])
      );
    return { reverse, held, voucherId };
  }
  const movements = (w: FactoryWorld) =>
    w.q("SELECT DISTINCT source_type FROM canonical_stock_movements WHERE company_id = $1", [w.companyId]);

  it("returns the exact quantity and value moved to the source and removes the transfer document", async () => {
    await withFactoryWorld(async (w) => {
      const { reverse, held, voucherId } = await transfer(w);
      const result = await reverse();
      expect(result.subLedgerDelta.toNumber()).toBe(0);
      expect(await held()).toEqual({ yard: "10 for 100", shop: "1 for 16" });
      expect(await w.q("SELECT id FROM stock_transfer_vouchers WHERE voucher_id = $1", [voucherId])).toEqual([]);
      expect(await movements(w)).toEqual([{ source_type: "voucher_delete_stock_transfer" }]);
    });
  });

  it("refuses, moving nothing, when the source location is not recorded", async () => {
    await withFactoryWorld(async (w) => {
      const { reverse, held } = await transfer(w, { source_location_id: null });
      await expect(reverse()).rejects.toThrow("its source or destination location is missing");
      expect(await held()).toEqual({ yard: "6 for 60", shop: "5 for 56" });
    });
  });
});

describe("the journals behind a linked intercompany receipt", () => {
  it("accepts only the original stock and local-charge postings, unchanged and to the recorded accounts", async () => {
    await withFactoryWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        const inventory = await ledgerOf(w, "INVENTORY", "Asset");
        const git = await ledgerOf(w, "GOODS_IN_TRANSIT", "Asset");
        const agent = await ledgerOf(w, `${w.tag}AG`, "Loans");
        const other = await ledgerOf(w, `${w.tag}OT`, "Loans");
        const engine = { source_module: "INTERCOMPANY_CONTAINER", posted_by_engine: true, voucher_date: "2026-06-20" };
        const pair = (debit: number, credit: number, amount: string) =>
          asStoredEvidence(w, () => {
            const native = { transaction_currency: "USD", rate_convention: "IDENTITY", historical_exchange_rate: "1" };
            const side = (d: string, c: string) => ({
              ...native,
              transaction_debit_amount: d,
              transaction_credit_amount: c,
              base_debit_amount: d,
              base_credit_amount: c,
            });
            return voucherOf(
              w,
              [
                [debit, amount, "0", side(amount, "0")],
                [credit, "0", amount, side("0", amount)],
              ],
              engine
            );
          });
        const receiptVoucher = await pair(inventory, git, "100.00");
        const localVoucher = await pair(inventory, agent, "20.00");
        const wrongAgent = await pair(inventory, other, "20.00");
        const trade = 880_001;
        const base = "ic-phase5-destination-receipt";
        const local = "ic-linked-local-offload-charges";
        const markers = await asStoredEvidence(w, async () => ({
          receipt: await postedAs(w, receiptVoucher, base, String(trade)),
          local: await postedAs(w, localVoucher, local, String(trade)),
          id: await insert("intercompany_destination_receipts", {
            trade_id: trade,
            relationship_id: 1,
            destination_company_id: w.companyId,
            location_id: w.locationId,
            inventory_account_id: inventory,
            git_account_id: git,
            receipt_voucher_id: receiptVoucher,
            request_key: "r1",
            request_fingerprint: "a".repeat(64),
            posting_date: "2026-06-20",
            landed_cost: "100.00",
            arrival_evidence: "Seen in the yard",
            reason: "Arrived",
            actor_user_id: w.userId,
            accounting_basis: "git",
            local_charge_total: "20.00",
            local_charge_voucher_id: localVoucher,
          }),
        }));
        const [receipt] = await db
          .select()
          .from(intercompanyDestinationReceipts)
          .where(and(eq(intercompanyDestinationReceipts.id, markers.id)));
        const charges = [{ kind: "duties", description: "Duties", amount: "20.00", creditAccountId: agent }];
        const verify = (over: Partial<typeof receipt> = {}, localCharges: unknown = charges) =>
          db.transaction((tx) => verifyLinkedReceiptJournalsTx(tx, { ...receipt, ...over }, localCharges));
        await expect(verify()).resolves.toMatchObject({
          receiptJournal: { id: receiptVoucher },
          localJournal: { id: localVoucher, lines: [{ debit: "20.00" }, { credit: "20.00" }] },
        });
        await expect(verify({ inventoryAccountId: other })).rejects.toThrow("inventory/GIT legs do not reconcile");
        await expect(verify({ accountingBasis: "historical-periodic" })).rejects.toThrow("Unverified historical");
        await expect(verify({ localChargeVoucherId: receiptVoucher })).rejects.toThrow("identity is missing");
        await expect(verify({ landedCost: "90.00" })).rejects.toThrow("missing, reversed or changed");
        await asStoredEvidence(w, () =>
          w.q("UPDATE accounting_posting_requests SET voucher_id = $1 WHERE id = $2", [wrongAgent, markers.local])
        );
        await expect(verify({ localChargeVoucherId: wrongAgent })).rejects.toThrow("differs from the reviewed receipt");
        const entry = (column: "transaction_currency" | "credit_amount", value: string) =>
          asStoredEvidence(w, () =>
            column === "transaction_currency"
              ? w.q("UPDATE voucher_entries SET transaction_currency = $1 WHERE voucher_id = $2", [
                  value,
                  receiptVoucher,
                ])
              : w.q(
                  `UPDATE voucher_entries SET credit_amount = $1::numeric, transaction_credit_amount = $1::numeric,
                     base_credit_amount = $1::numeric WHERE voucher_id = $2 AND credit_amount > 0`,
                  [value, receiptVoucher]
                )
          );
        await entry("credit_amount", "99.00");
        await expect(verify()).rejects.toThrow("does not balance");
        await entry("transaction_currency", "EUR");
        await expect(verify()).rejects.toThrow("inconsistent ledger or currency evidence");
      },
      { companyType: "erp" }
    );
  });
});
