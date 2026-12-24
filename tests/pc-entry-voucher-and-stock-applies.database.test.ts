/**
 * Journals, payments, reversals, stock items and transfers entered on an
 * offline PC, applied in the cloud: who may still write, repeats, records the
 * cloud no longer has, and refusals by the posting code held for a reviewer.
 */
import { describe, expect, it } from "vitest";

import { PHASE9_HANDLERS } from "../server/edge/eventStreamOperatorApply";
import { phase9JournalApplyHandler } from "../server/edge/journalApply";
import { phase9JournalEditApplyHandler } from "../server/edge/journalEditApply";
import {
  PHASE9_JOURNAL_CHANGED_CONFLICT,
  PHASE9_JOURNAL_KIND,
  phase9JournalEditEnvelope,
  phase9JournalEnvelope,
  type Phase9JournalInputs,
  type Phase9JournalVoucherRef,
} from "../server/edge/journalEnvelope.mjs";
import { phase9PaymentDeleteEnvelope, phase9PaymentEditEnvelope } from "../server/edge/paymentEnvelope.mjs";
import { phase9PaymentDeleteApplyHandler, phase9PaymentEditApplyHandler } from "../server/edge/paymentFollowUpApply";
import { phase9PosSaleCancelApplyHandler } from "../server/edge/posSaleCancelApply";
import { phase9PosSaleEditApplyHandler } from "../server/edge/posSaleEditApply";
import { phase9PosSaleCancelEnvelope, phase9PosSaleEditEnvelope } from "../server/edge/posSaleEnvelope.mjs";
import { phase9StockItemEditApplyHandler } from "../server/edge/stockItemEditApply";
import {
  PHASE9_STOCK_ITEM_CHANGED_CONFLICT,
  phase9StockItemEditEnvelope,
  type Phase9StockItemChange,
} from "../server/edge/stockItemEditEnvelope.mjs";
import { phase9VoucherReversalApplyHandler } from "../server/edge/voucherReversalApply";
import {
  PHASE9_REVERSAL_CHANGED_CONFLICT,
  phase9VoucherReversalEnvelope,
  type Phase9VoucherReversalEvidence,
} from "../server/edge/voucherReversalEnvelope.mjs";
import { rowInserter } from "./helpers/insertRow";
import { expectHeld, PC_SITE, pcActor, pcEvent, recordAppliedEntry } from "./helpers/pcEvents";
import { MISSING_ID } from "./helpers/routeReplies";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const DAY = "2026-05-04";
const SHA = "c".repeat(64);
const base = { overrideConflicts: [], siteId: PC_SITE };

/** The actor fields of the entries that carry no business date of their own. */
function actorOnly(w: FactoryWorld) {
  const { businessDate: _day, ...actor } = pcActor(w);
  return actor;
}

async function twoAccounts(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const make = (suffix: string, type: string) =>
    insert("ledger_accounts", {
      company_id: w.companyId,
      code: `${w.tag}${suffix}`,
      name: `Account ${suffix}`,
      account_type: type,
    });
  return { rent: await make("X", "Expense"), till: await make("T", "Cash") };
}

function journal(a: { rent: number; till: number }, over: Partial<Phase9JournalInputs> = {}): Phase9JournalInputs {
  return {
    voucherDate: DAY,
    entries: [
      { type: "DR", accountType: "ledger", accountId: a.rent, amount: "50.00", narration: "May rent" },
      { type: "CR", accountType: "ledger", accountId: a.till, amount: "50.00", narration: null },
    ],
    notes: "Rent offline",
    optional: false,
    currency: "USD",
    exchangeRate: null,
    effectiveDate: null,
    ...over,
  };
}

const journalEvent = (w: FactoryWorld, input: Phase9JournalInputs) =>
  pcEvent(w, phase9JournalEnvelope({ ...actorOnly(w), localVoucherId: 71, journal: input }));

const journalEdit = (w: FactoryWorld, voucherRef: Phase9JournalVoucherRef, input: Phase9JournalInputs) =>
  pcEvent(
    w,
    phase9JournalEditEnvelope({
      ...actorOnly(w),
      localVoucherId: 71,
      voucherRef,
      beforeSha256: SHA,
      journal: input,
    })
  );

function reversalEvent(w: FactoryWorld, over: Partial<Phase9VoucherReversalEvidence>) {
  return pcEvent(
    w,
    phase9VoucherReversalEnvelope({
      ...actorOnly(w),
      localVoucherId: 72,
      voucherRef: { origin: "lan", localVoucherId: 71 },
      beforeSha256: SHA,
      mode: "exact",
      reversal: { reversalDate: DAY, reason: null, description: null },
      ...over,
    })
  );
}

describe("who may still have an offline entry applied", () => {
  it("refuses every kind of entry from someone who no longer belongs to the company", async () => {
    await withFactoryWorld(async (w) => {
      const event = journalEvent(w, journal({ rent: 1, till: 2 }));
      const refused: string[] = [];
      for (const [kind, handler] of Object.entries(PHASE9_HANDLERS)) {
        const stranger = { ...event, kind, actorUserId: "nobody" };
        await expectHeld(
          Reflect.apply(handler.authorize, handler, [w.client, stranger]),
          "PHASE9_ACTOR_ACCESS_REVOKED",
          { actorUserId: "nobody" }
        );
        refused.push(kind);
      }
      expect(refused).toHaveLength(36);
    });
  });

  it("asks for the stock transfer action before a manager finalizes or reviews a transfer", async () => {
    await withFactoryWorld(async (w) => {
      const finalize = PHASE9_HANDLERS["stock.transfer-finalize.v1"];
      const event = journalEvent(w, journal({ rent: 1, till: 2 }));
      const attempt = () => Reflect.apply(finalize.authorize, finalize, [w.client, event]);
      await expect(attempt()).resolves.toBeUndefined();
      await w.setRole("Manager");
      await rowInserter(w.one)("role_feature_permissions", {
        company_id: w.companyId,
        role: "Manager",
        feature_key: "act_transfer_stock",
        enabled: false,
      });
      await expectHeld(attempt(), "PHASE9_ACTOR_ROLE_NOT_PERMITTED", {
        actorUserId: w.userId,
        role: "Manager",
        action: "act_transfer_stock",
      });
    });
  });
});

describe("journals and reversals from an offline PC", () => {
  it("posts a journal once with its factory daybook row, and reverses it once", async () => {
    await withFactoryWorld(async (w) => {
      const a = await twoAccounts(w);
      await rowInserter(w.one)("factory_settings", { company_id: w.companyId });
      const event = journalEvent(w, journal(a, { currency: "CFA", exchangeRate: "500", notes: null }));
      const posted = await phase9JournalApplyHandler.apply(w.client, event);
      expect(posted).toMatchObject({ outcome: "cloud-applied", businessDate: DAY });
      const [voucher] = await w.q("SELECT voucher_number, total_amount::text FROM vouchers WHERE id = $1", [
        posted.cloudRef,
      ]);
      expect(voucher.total_amount).toBe("0.10");
      const daybook = () =>
        w.q(
          `SELECT description, currency_code, amount_currency::numeric::float AS native, amount_usd::numeric::float AS usd
             FROM factory_daybook_entries WHERE company_id = $1`,
          [w.companyId]
        );
      const row = {
        description: `Journal voucher #${String(voucher.voucher_number)}`,
        currency_code: "CFA",
        native: 50,
        usd: 0.1,
      };
      expect(await daybook()).toEqual([row]);
      expect(await phase9JournalApplyHandler.apply(w.client, event)).toEqual({ ...posted, outcome: "already-present" });
      expect(await daybook()).toEqual([row]);

      const reversal = phase9VoucherReversalApplyHandler;
      const approved = { ...base, overrideConflicts: [PHASE9_REVERSAL_CHANGED_CONFLICT] };
      await expectHeld(reversal.apply(w.client, reversalEvent(w, {}), approved), "PHASE9_REVERSAL_ORIGINAL_MISSING", {
        voucher: { origin: "lan", localVoucherId: 71 },
      });
      await recordAppliedEntry(w, {
        stream: "payments",
        kind: PHASE9_JOURNAL_KIND,
        localRef: 71,
        cloudRef: posted.cloudRef,
      });
      const undated = reversalEvent(w, { reversal: { reversalDate: null, reason: null, description: null } });
      const reversed = await reversal.apply(w.client, undated, approved);
      expect(reversed.businessDate).toBe(new Date().toISOString().slice(0, 10));
      const lines = await w.q(
        `SELECT ledger_account_id, debit_amount::numeric::float AS dr, credit_amount::numeric::float AS cr
           FROM voucher_entries WHERE voucher_id = $1 ORDER BY id`,
        [reversed.cloudRef]
      );
      expect(lines).toEqual([
        { ledger_account_id: a.rent, dr: 0, cr: 0.1 },
        { ledger_account_id: a.till, dr: 0.1, cr: 0 },
      ]);
      expect(await reversal.verify(w.client, undated, reversed)).toBe(true);
      // The same voucher again, by the other kind of reversal.
      await expectHeld(
        reversal.apply(
          w.client,
          reversalEvent(w, {
            mode: "reverse",
            reversal: { reversalDate: DAY, reason: "Entered twice", description: null },
          }),
          approved
        ),
        "PHASE9_REVERSAL_REFUSED"
      );
    });
  });

  it("holds a journal the posting code refuses", async () => {
    await withFactoryWorld(async (w) => {
      const a = await twoAccounts(w);
      const unbalanced = journal(a);
      unbalanced.entries[1].amount = "49.00";
      const event = { ...journalEvent(w, journal(a)) };
      await expectHeld(
        phase9JournalApplyHandler.apply(w.client, { ...event, payload: { ...event.payload, journal: unbalanced } }),
        "PHASE9_JOURNAL_REFUSED",
        { message: "Total debits must equal total credits" }
      );
      const foreign = journalEvent(w, journal({ ...a, rent: MISSING_ID }));
      await expectHeld(phase9JournalApplyHandler.apply(w.client, foreign), "PHASE9_JOURNAL_REFUSED");
    });
  });

  it("follows an edited journal to its cloud voucher and holds what cannot be edited", async () => {
    await withFactoryWorld(async (w) => {
      const a = await twoAccounts(w);
      const handler = phase9JournalEditApplyHandler;
      const approved = { ...base, overrideConflicts: [PHASE9_JOURNAL_CHANGED_CONFLICT] };
      const lan: Phase9JournalVoucherRef = { origin: "lan", localVoucherId: 71 };
      await expectHeld(handler.apply(w.client, journalEdit(w, lan, journal(a)), approved), "PHASE9_JOURNAL_MISSING", {
        voucher: lan,
      });
      await expectHeld(
        handler.apply(w.client, journalEdit(w, { origin: "cloud", voucherId: MISSING_ID }, journal(a)), approved),
        "PHASE9_JOURNAL_MISSING"
      );
      const posted = await phase9JournalApplyHandler.apply(w.client, journalEvent(w, journal(a)));
      await recordAppliedEntry(w, {
        stream: "payments",
        kind: PHASE9_JOURNAL_KIND,
        localRef: 71,
        cloudRef: posted.cloudRef,
      });
      const wrong = journalEdit(w, lan, journal({ ...a, rent: MISSING_ID }));
      await expectHeld(handler.apply(w.client, wrong, approved), "PHASE9_JOURNAL_EDIT_REFUSED");
      const edit = journalEdit(w, lan, journal(a, { notes: "Rent corrected" }));
      expect(await handler.apply(w.client, edit, approved)).toEqual({
        outcome: "cloud-applied",
        cloudRef: posted.cloudRef,
        businessDate: DAY,
      });
      expect(await w.q("SELECT description FROM vouchers WHERE id = $1", [posted.cloudRef])).toEqual([
        { description: "Rent corrected" },
      ]);
    });
  });
});

describe("payments and sales the cloud no longer has", () => {
  it("names the voucher in the conflict instead of creating or changing anything", async () => {
    await withFactoryWorld(async (w) => {
      const a = await twoAccounts(w);
      const voucherRef = { origin: "cloud" as const, voucherId: MISSING_ID };
      const target = { ...actorOnly(w), localVoucherId: 73, voucherRef, beforeSha256: SHA };
      const voucher = {
        voucherType: "Payment" as const,
        voucherDate: DAY,
        paymentAccountType: "ledger",
        paymentAccountId: a.till,
        entries: [{ accountType: "ledger", accountId: a.rent, amount: "5.00" }],
        notes: null,
        optional: false,
        currency: "USD",
        exchangeRate: null,
        effectiveDate: null,
      };
      const missing = { voucher: voucherRef, voucherId: MISSING_ID };
      await expectHeld(
        phase9PaymentEditApplyHandler.apply(
          w.client,
          pcEvent(w, phase9PaymentEditEnvelope({ ...target, voucher })),
          base
        ),
        "PHASE9_PAYMENT_MISSING",
        missing
      );
      await expectHeld(
        phase9PaymentDeleteApplyHandler.apply(w.client, pcEvent(w, phase9PaymentDeleteEnvelope(target)), base),
        "PHASE9_PAYMENT_MISSING",
        missing
      );

      const sale = { clientSaleId: null, voucherId: MISSING_ID };
      const edit = {
        description: null,
        isCreditSale: false,
        locationId: w.locationId,
        paymentAccountId: a.till,
        paymentAccountType: "cash" as const,
        voucherDate: null,
        items: [{ existing: false, stockItemId: 1, quantity: "1", sellingPrice: "2" }],
      };
      await expectHeld(
        phase9PosSaleEditApplyHandler.apply(
          w.client,
          pcEvent(w, phase9PosSaleEditEnvelope({ ...pcActor(w), localVoucherId: 74, voucherRef: sale, edit }))
        ),
        "PHASE9_POS_SALE_MISSING",
        sale
      );
      await expectHeld(
        phase9PosSaleCancelApplyHandler.apply(
          w.client,
          pcEvent(w, phase9PosSaleCancelEnvelope({ ...pcActor(w), localVoucherId: 74, voucherRef: sale }))
        ),
        "PHASE9_POS_SALE_MISSING",
        sale
      );
      const [{ count }] = await w.q("SELECT count(*)::int AS count FROM vouchers WHERE company_id = $1", [w.companyId]);
      expect(count).toBe(0);
    });
  });
});

describe("stock items edited on an offline PC", () => {
  it("applies status, group, price and extra code together, and reads each back", async () => {
    await withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const item = async (code: string) =>
        insert("stock_items", { company_id: w.companyId, code, name: code, uom: "BALE", selling_price: "10" });
      const id = await item("OFFA");
      const other = await item("OFFB");
      const group = await insert("stock_groups", { company_id: w.companyId, code: "SHOES", name: "Shoes" });
      const event = (changes: Phase9StockItemChange[]) =>
        pcEvent(
          w,
          phase9StockItemEditEnvelope({
            ...pcActor(w),
            localEditId: 81,
            route: "PATCH /api/stock-items/:id",
            changes,
          })
        );
      const change = (field: string, before: string | null, after: string): Phase9StockItemChange => ({
        target: "item",
        stockItemId: id,
        code: "OFFA",
        field,
        before,
        after,
      });
      const alias = (stockItemId: number, code: string): Phase9StockItemChange => ({
        target: "alias",
        stockItemId,
        code,
        field: "aliasCode",
        before: null,
        after: "ALT-1",
      });
      const handler = phase9StockItemEditApplyHandler;
      const edit = event([
        change("active", "true", "false"),
        change("stockGroupId", null, String(group)),
        {
          target: "location-price",
          stockItemId: id,
          code: "OFFA",
          field: "sellingPrice",
          locationId: w.locationId,
          before: null,
          after: "12.5",
        },
        alias(id, "OFFA"),
      ]);
      const applied = await handler.apply(w.client, edit, base);
      expect(applied).toEqual({ outcome: "cloud-applied", cloudRef: id, businessDate: DAY });
      expect(await handler.verify(w.client, edit, applied)).toBe(true);
      expect(await handler.verify(w.client, edit, { ...applied, cloudRef: other })).toBe(false);
      expect(await w.q("SELECT active, stock_group_id FROM stock_items WHERE id = $1", [id])).toEqual([
        { active: false, stock_group_id: group },
      ]);
      expect(await handler.apply(w.client, edit, base)).toEqual({ ...applied, outcome: "already-present" });

      const back = event([change("name", "Old", "New")]);
      await expectHeld(handler.apply(w.client, back, base), PHASE9_STOCK_ITEM_CHANGED_CONFLICT, {
        changed: [{ stockItemId: id, field: "name", lan: "Old", cloud: "OFFA" }],
        count: 1,
      });
      expect(await handler.verify(w.client, back, applied)).toBe(false);
      await expectHeld(handler.apply(w.client, event([alias(other, "OFFB")]), base), "PHASE9_STOCK_ALIAS_TAKEN", {
        aliasCode: "ALT-1",
        cloudStockItemId: id,
      });
      await expectHeld(handler.apply(w.client, event([alias(MISSING_ID, "GONE")]), base), "PHASE9_STOCK_ITEM_MISSING", {
        stockItemId: MISSING_ID,
        code: "GONE",
        cloudCode: null,
      });
      await expectHeld(
        handler.apply(w.client, event([change("stockGroupId", String(group), String(MISSING_ID))]), base),
        "PHASE9_STOCK_ITEM_REFERENCE_MISSING",
        { table: "stock_groups", id: MISSING_ID }
      );
    });
  });
});
