import { readSackProfitability } from "../server/services/retail/read-sack-profitability/readSackProfitability";
import {
  createRetailTransferDocumentTx,
  deleteRetailTransferDocumentTx,
} from "../server/services/retail/retail-transfer-documents/retailTransferDocuments";
import { writeOrdinarySackStockTx } from "../server/services/retail/ordinarySackStockTx";
import { receiveSackDispatchTx } from "../server/services/retail/receiveSackDispatchTx";
import { lockSackPosCompanyTx } from "../server/services/retail/retailSackPosStockTx";
import { trackRetailStockValueTx } from "../server/services/retail/retailInventoryJournal";
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { db } from "../server/db";
import { companyBusinessDate } from "../server/services/accounting/companyBusinessDate";
import { saveSackIntakeDraft, getSackIntake } from "../server/services/retail/retailSackIntakeDraft";
import { changeSackContents } from "../server/services/retail/change-sack-contents/changeSackContents";
import { confirmSackIntake } from "../server/services/retail/confirm-sack-intake/confirmSackIntake";
import { previewSackSubmission } from "../server/services/retail/planSackSubmission";
import { submitPendingSack } from "../server/services/retail/submitPendingSack";
import {
  offloadSubmittedSacks,
  readOffloadSource,
  sackBulkOffloadSchema,
} from "../server/services/retail/offloadSubmittedSack";
import { previewSackOffload, listSackOffloadHistory } from "../server/services/retail/readSackOffload";
import { readSackLocationInventory } from "../server/services/retail/readSackLocationInventory";
import { ensureRetailAccountingSettingsTx } from "../server/services/retail/retail-accounting-settings/retailAccountingSettingsService";
import { ledgerBalanceOf } from "../server/services/retail/planRetailInventoryOpeningTx";
import { reverseExternalPendingSack } from "../server/services/retail/reverse-external-pending-sack/reverseExternalPendingSack";
import { readSackAwareRetailValue } from "../server/services/retail/retail-sack-custody/readSackAwareRetailValue";

const item = (name: string, quantity: number) => ({
  name,
  quantity,
  category: "Clothing",
  brand: "Other / No Brand",
  size: "One Size",
  color: "Default",
  sellingPrice: 5,
  sku: "",
  barcode: "",
  imageUrls: [],
});
async function fixture(w: FactoryWorld) {
  await w.q("UPDATE companies SET company_type='retail' WHERE id=$1", [w.companyId]);
  const supplierId = await w.one(
    "INSERT INTO suppliers(company_id,code,legal_name,email) VALUES($1,$2,'Test supplier','') RETURNING id",
    [w.companyId, w.tag + "SUP"]
  );
  const mainId = await w.one("INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Main') RETURNING id", [
    w.companyId,
    w.tag + "MAIN",
  ]);
  const otherId = await w.one("INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Other') RETURNING id", [
    w.companyId,
    w.tag + "ALT",
  ]);
  const actor = { userId: w.userId };
  const date = await db.transaction((tx) => companyBusinessDate(w.companyId, tx));
  const make = async (suffix: string, cost: string, lines: ReturnType<typeof item>[]) => {
    const draft = await saveSackIntakeDraft(w.companyId, w.userId, {
      sourceType: "external",
      idempotencyKey: w.tag + "-sack-" + suffix,
      supplierId,
      locationId: w.locationId,
      sackReference: w.tag + "-B-" + suffix,
      invoiceReference: w.tag + "-INV-" + suffix,
      invoiceDate: date,
      currency: "USD",
      totalCost: cost,
      exchangeRate: "1",
    });
    await changeSackContents(w.companyId, draft.operationId, w.userId, {
      kind: "append",
      source: "excel",
      expectedVersion: 0,
      requestId: w.tag + "-items-" + suffix,
      fileDigest: (suffix === "A" ? "a" : "b").repeat(64),
      lines,
    });
    await confirmSackIntake(w.companyId, draft.operationId, actor, { expectedVersion: 1, confirmNewPayable: true });
    const review = await previewSackSubmission(w.companyId, draft.operationId);
    const saved = await submitPendingSack(w.companyId, draft.operationId, review.version, actor, review.fingerprint);
    return { id: draft.operationId, ...readOffloadSource(draft.operationId, saved) };
  };
  const send = (raw: unknown) => offloadSubmittedSacks(w.companyId, raw, actor);
  const supplierBalance = async () =>
    Number(
      (
        await w.q(
          "SELECT COALESCE(sum(e.credit_amount-e.debit_amount),0)::text AS total FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id WHERE v.company_id=$1 AND e.supplier_id=$2 AND v.deleted_at IS NULL AND NOT v.optional",
          [w.companyId, supplierId]
        )
      )[0].total
    );
  const counts = async () => ({
    vouchers: Number((await w.q("SELECT count(*) n FROM vouchers WHERE company_id=$1", [w.companyId]))[0].n),
    operations: Number(
      (await w.q("SELECT count(*) n FROM retail_stock_operations WHERE company_id=$1", [w.companyId]))[0].n
    ),
    movements: Number(
      (await w.q("SELECT count(*) n FROM retail_stock_movements WHERE company_id=$1", [w.companyId]))[0].n
    ),
  });
  const stock = async () =>
    await w.q(
      "SELECT location_id,variant_id,quantity,average_cost FROM retail_variant_inventory WHERE company_id=$1 ORDER BY location_id,variant_id",
      [w.companyId]
    );
  const distinctMainAccount = async () => {
    const id = await w.one(
      "INSERT INTO ledger_accounts(company_id,code,name,account_type,opening_balance) VALUES($1,$2,'Main inventory','Asset',0) RETURNING id",
      [w.companyId, w.tag + "MAININV"]
    );
    await db.transaction((tx) => ensureRetailAccountingSettingsTx(tx, w.companyId, mainId));
    await w.q(
      "UPDATE retail_accounting_settings SET inventory_asset_ledger_account_id=$3 WHERE company_id=$1 AND location_id=$2",
      [w.companyId, mainId, id]
    );
    return id;
  };
  return { make, send, stock, counts, supplierBalance, mainId, otherId, distinctMainAccount };
}

describe("Phase 6 sack offload transaction", () => {
  it("rejects cross-company overrides and unknown cost inputs in the strict API contract", () => {
    const p = {
      companyId: 1,
      idempotencyKey: "offload-request-1",
      toLocationId: 2,
      sacks: [{ sackId: 3, expectedVersion: 4, mode: "all" }],
    };
    expect(sackBulkOffloadSchema.safeParse(p).success).toBe(true);
    expect(sackBulkOffloadSchema.safeParse({ ...p, sacks: [{ ...p.sacks[0], costPrice: 0 }] }).success).toBe(false);
    expect(
      sackBulkOffloadSchema.safeParse({
        ...p,
        sacks: [{ sackId: 3, expectedVersion: 4, mode: "partial", lines: [{ variantId: 4, quantity: 0 }] }],
      }).success
    ).toBe(false);
  });
  it("offloads 80 then 120, retains source identities, never double posts and keeps the original supplier credit", () =>
    withFactoryWorld(async (w) => {
      const f = await fixture(w),
        sack = await f.make("A", "200", [item("Shirt", 150), item("Trouser", 50)]);
      const mainAccount = await f.distinctMainAccount();
      const preview = await previewSackOffload(w.companyId, {
        companyId: String(w.companyId),
        sackIds: String(sack.id),
      });
      expect(preview.sacks[0]).toMatchObject({ remainingQuantity: 200, remainingValue: "200.000000" });
      const firstInput = {
        companyId: w.companyId,
        idempotencyKey: w.tag + "-partial",
        toLocationId: f.mainId,
        sacks: [
          {
            sackId: sack.id,
            expectedVersion: sack.version,
            mode: "partial",
            lines: [{ variantId: sack.batches[0].variantId, quantity: 80 }],
          },
        ],
      };
      // The receiving journal alone is insufficient if the original supplier
      // receipt is missing. Failed transfer must roll back all stock/postings.
      const [receipt] = await w.q("SELECT id FROM vouchers WHERE company_id=$1 AND voucher_number=$2", [
        w.companyId,
        `RETAIL-SACK-${sack.id}`,
      ]);
      const originalBefore = await f.counts(),
        originalStock = await f.stock();
      await w.q("UPDATE vouchers SET deleted_at=now() WHERE company_id=$1 AND id=$2", [w.companyId, receipt.id]);
      await expect(f.send(firstInput)).rejects.toThrow(/Original pending sack voucher/);
      expect(await f.counts()).toEqual(originalBefore);
      expect(await f.stock()).toEqual(originalStock);
      await w.q("UPDATE vouchers SET deleted_at=NULL WHERE company_id=$1 AND id=$2", [w.companyId, receipt.id]);
      const first = await f.send(firstInput);
      expect(first).toMatchObject({
        movedQuantity: 80,
        movedValue: "80.000000",
        sacks: [{ remainingQuantity: 120, bookedValue: "80.00" }],
      });
      const checkpoint = await f.counts();
      expect(await f.send(firstInput)).toMatchObject({ operationId: first.operationId, replayed: true });
      expect(await f.counts()).toEqual(checkpoint);
      await expect(f.send({ ...firstInput, toLocationId: f.otherId })).rejects.toThrow(/Request ID already used/);
      await expect(f.send({ ...firstInput, idempotencyKey: w.tag + "-stale" })).rejects.toThrow(/changed/);
      const latest = await previewSackOffload(w.companyId, {
        companyId: String(w.companyId),
        sackIds: String(sack.id),
      });
      expect(latest.sacks[0]).toMatchObject({
        remainingQuantity: 120,
        priorQuantity: 80,
        destinationLocationId: f.mainId,
      });
      expect(latest.destinations.map((l) => l.id)).toEqual([f.mainId]);
      const rest = {
        companyId: w.companyId,
        idempotencyKey: w.tag + "-rest",
        toLocationId: f.mainId,
        sacks: [{ sackId: sack.id, expectedVersion: latest.sacks[0].version, mode: "all" }],
      };
      // Corrupt only the disposable fixture's event metadata; no production data.
      const eventId = first.sacks[0].operationId;
      const [original] = await w.q("SELECT metadata FROM retail_stock_operations WHERE id=$1 AND company_id=$2", [
        eventId,
        w.companyId,
      ]);
      await w.q(
        "UPDATE retail_stock_operations SET metadata=jsonb_set(metadata,'{cumulativeValue}',to_jsonb('79.000000'::text)) WHERE id=$1 AND company_id=$2",
        [eventId, w.companyId]
      );
      const badBefore = await f.counts(),
        badStock = await f.stock();
      await expect(f.send(rest)).rejects.toThrow(/Prior offload cumulative value changed/);
      expect(await f.counts()).toEqual(badBefore);
      expect(await f.stock()).toEqual(badStock);
      await w.q("UPDATE retail_stock_operations SET metadata=$3::jsonb WHERE id=$1 AND company_id=$2", [
        eventId,
        w.companyId,
        JSON.stringify(original.metadata),
      ]);
      const second = await f.send(rest);
      expect(second).toMatchObject({
        movedQuantity: 120,
        sacks: [{ remainingQuantity: 0, cumulativeBookedValue: "200.00" }],
      });
      const exact = await readSackLocationInventory(w.companyId, {
        companyId: String(w.companyId),
        sackId: String(sack.id),
        status: "remaining",
      });
      expect(exact.summary).toMatchObject({
        receivingQuantity: 0,
        availableQuantity: 200,
        remainingValue: "200.000000",
      });
      expect(
        exact.rows.every(
          (r) => r.sackId === sack.id && r.locationId === f.mainId && r.originalLocationId === w.locationId
        )
      ).toBe(true);
      expect(await f.supplierBalance()).toBe(200);
      const value = await db.transaction((tx) => ledgerBalanceOf(tx, w.companyId, [mainAccount]));
      expect(value.toFixed(2)).toBe("200.00");
      const sourceValue = await db.transaction((tx) => ledgerBalanceOf(tx, w.companyId, [sack.receivingAccountId]));
      expect(sourceValue.toFixed(2)).toBe("0.00");
      const history = await listSackOffloadHistory(w.companyId, sack.id, { companyId: String(w.companyId) });
      expect(history.rows).toHaveLength(2);
      expect(history.rows.map((r) => r.movedQuantity)).toEqual([120, 80]);
      expect(history.rows.every((r) => r.voucherId !== null)).toBe(true);
      const rows = await f.stock();
      expect(rows.filter((r) => r.location_id === w.locationId).every((r) => Number(r.quantity) === 0)).toBe(true);
      expect(rows.filter((r) => r.location_id === f.mainId).reduce((n, r) => n + Number(r.quantity), 0)).toBe(200);
    }));
  it("reverses only untouched submitted external sack stock and both original journals, preserving a second receipt", () =>
    withFactoryWorld(async (w) => {
      const f = await fixture(w),
        a = await f.make("A", "200", [item("Shirt", 200)]),
        b = await f.make("B", "60", [item("Shirt", 30)]);
      const actor = { userId: w.userId };
      const request = {
        expectedVersion: a.version,
        reason: "Supplier accepted return of submitted sack",
        confirmSupplierCredit: true,
        confirmStockRemoval: true,
      };
      const reverse = (raw: unknown) => reverseExternalPendingSack(w.companyId, a.id, raw, actor);
      expect(a.batches[0].variantId).toBe(b.batches[0].variantId);
      expect((await readSackAwareRetailValue(db, w.companyId)).value.toFixed(2)).toBe("260.00");
      await expect(reverse({ ...request, confirmStockRemoval: undefined })).rejects.toThrow(/Confirm removal/);
      const reversal = await reverse(request);
      if (!("reversalVoucherId" in reversal)) throw new Error("expected a newly posted reversal, not a replay");
      const result = reversal;
      expect(result).toMatchObject({
        status: "reversed",
        reversedFromStatus: "submitted",
        reversedStockQuantity: 200,
        version: a.version + 1,
        replayed: false,
      });
      expect(Number(result.reversalVoucherId)).toBeGreaterThan(0);
      expect(Number(result.submissionReversalVoucherId)).toBeGreaterThan(0);
      const [submissionReverse] = await w.q(
        "SELECT reversal_of_voucher_id FROM vouchers WHERE company_id=$1 AND id=$2",
        [w.companyId, result.submissionReversalVoucherId]
      );
      const [submissionOriginal] = await w.q("SELECT id FROM vouchers WHERE company_id=$1 AND voucher_number=$2", [
        w.companyId,
        `RETAIL-SACK-SUB-${a.id}`,
      ]);
      expect(submissionReverse.reversal_of_voucher_id).toBe(submissionOriginal.id);
      expect(await f.supplierBalance()).toBe(60);
      const rows = await f.stock();
      expect(
        rows
          .filter((r) => r.location_id === w.locationId && r.variant_id === a.batches[0].variantId)
          .map((r) => [Number(r.quantity), Number(r.average_cost)])
      ).toEqual([[30, 2]]);
      expect((await readSackAwareRetailValue(db, w.companyId)).value.toFixed(2)).toBe("60.00");
      expect((await readSackLocationInventory(w.companyId, { sackId: String(b.id) })).summary).toMatchObject({
        receivingQuantity: 30,
        remainingValue: "60.000000",
      });
      const counts = await f.counts();
      expect(await reverse(request)).toMatchObject({
        replayed: true,
        reversalVoucherId: result.reversalVoucherId,
        submissionReversalVoucherId: result.submissionReversalVoucherId,
      });
      expect(await f.counts()).toEqual(counts);
    }));
  it("returns a partially offloaded sack from both locations and posts the supplier and distribution corrections once", () =>
    withFactoryWorld(async (w) => {
      const f = await fixture(w),
        s = await f.make("A", "200", [item("Shirt", 200)]);
      const transfer = await f.send({
        companyId: w.companyId,
        idempotencyKey: w.tag + "-move",
        toLocationId: f.mainId,
        sacks: [
          {
            sackId: s.id,
            expectedVersion: s.version,
            mode: "partial",
            lines: [{ variantId: s.batches[0].variantId, quantity: 1 }],
          },
        ],
      });
      const request = {
        expectedVersion: transfer.sacks[0].version,
        reason: "Supplier requested reversal",
        confirmSupplierCredit: true,
        confirmStockRemoval: true,
      };
      const reversed = await reverseExternalPendingSack(w.companyId, s.id, request, { userId: w.userId });
      expect(reversed).toMatchObject({ replayed: false, status: "reversed", reversedStockQuantity: 200 });
      expect((await f.stock()).every((r) => Number(r.quantity) === 0)).toBe(true);
      expect(await f.supplierBalance()).toBe(0);
      const counts = await f.counts();
      expect(await reverseExternalPendingSack(w.companyId, s.id, request, { userId: w.userId })).toMatchObject({
        replayed: true,
      });
      expect(await f.counts()).toEqual(counts);
    }));
  it("preserves piece custody and booked cents across transfer, dispatch, receive, shortage, and untracked gain", () =>
    withFactoryWorld(async (w) => {
      const f = await fixture(w),
        s = await f.make("A", "1", [item("Shirt", 3)]),
        variantId = s.batches[0].variantId;
      const main = await f.distinctMainAccount(),
        actor = { userId: w.userId };
      await f.send({
        companyId: w.companyId,
        idempotencyKey: w.tag + "-off",
        toLocationId: f.mainId,
        sacks: [{ sackId: s.id, expectedVersion: s.version, mode: "all" }],
      });
      const total = async () => (await readSackAwareRetailValue(db, w.companyId)).value.toFixed(2);
      const at = (id: number) =>
        db.transaction(async (tx) => (await ledgerBalanceOf(tx, w.companyId, [id])).toFixed(2));
      const transfer = await db.transaction((tx) =>
        createRetailTransferDocumentTx(
          tx,
          w.companyId,
          {
            idempotencyKey: w.tag + "-move",
            fromLocationId: f.mainId,
            toLocationId: f.otherId,
            items: [{ variantId, quantity: 1 }],
          },
          actor,
          false
        )
      );
      expect(await at(main)).toBe("0.67");
      expect(await total()).toBe("1.00");
      await db.transaction((tx) =>
        deleteRetailTransferDocumentTx(tx, w.companyId, transfer.operationId, 0, actor, () => undefined)
      );
      expect(await at(main)).toBe("1.00");
      const dispatch = await w.one(
        "INSERT INTO retail_stock_operations(company_id,operation_type,idempotency_key,created_by,metadata) VALUES($1,'transfer_dispatch',$2,$3,'{}') RETURNING id",
        [w.companyId, w.tag + "-transit", w.userId]
      );
      const moved = await db.transaction(async (tx) => {
        await lockSackPosCompanyTx(tx, w.companyId);
        return writeOrdinarySackStockTx(tx, {
          companyId: w.companyId,
          variantId,
          locationId: f.mainId,
          kind: "transfer",
          destination: f.otherId,
          quantity: 2,
          documentId: dispatch,
          revision: 0,
          reverse: false,
          deferred: true,
          eventKey: "fixture-dsp-" + dispatch,
          actor,
          tracker: await trackRetailStockValueTx(tx, w.companyId, [{ variantId, locationId: f.mainId }]),
        });
      });
      expect(moved?.allocation).toMatchObject({ trackedBookedCost: "0.67", legacyQuantity: 0 });
      expect((await readSackProfitability(w.companyId, { sackId: s.id })).summary).toMatchObject({
        remainingQuantity: 3,
        inTransitQuantity: 2,
        remainingCost: "1.00",
      });
      expect(await at(main)).toBe("0.33");
      expect(await total()).toBe("0.33");
      expect(
        (await readSackLocationInventory(w.companyId, { sackId: String(s.id), status: "in_transit" })).rows
      ).toHaveLength(1);
      await db.transaction(async (tx) => {
        await lockSackPosCompanyTx(tx, w.companyId);
        return receiveSackDispatchTx(tx, {
          companyId: w.companyId,
          documentId: dispatch,
          variantId,
          from: f.mainId,
          to: f.otherId,
          quantity: 2,
          allocation: moved?.allocation,
          actor,
          tracker: await trackRetailStockValueTx(tx, w.companyId, [{ variantId, locationId: f.otherId }]),
        });
      });
      expect(await total()).toBe("1.00");
      const adjust = (target: number) =>
        db.transaction(async (tx) => {
          await lockSackPosCompanyTx(tx, w.companyId);
          return writeOrdinarySackStockTx(tx, {
            companyId: w.companyId,
            variantId,
            locationId: f.otherId,
            kind: "adjust",
            target,
            gainCost: "2",
            eventKey: "fixture-count-" + dispatch + "-" + target,
            actor,
            tracker: await trackRetailStockValueTx(tx, w.companyId, [{ variantId, locationId: f.otherId }]),
          });
        });
      expect((await adjust(1))?.allocation).toMatchObject({ trackedBookedCost: "0.33", exactCost: "0.333334" });
      expect(await total()).toBe("0.67");
      expect((await adjust(2))?.allocation).toMatchObject({ untrackedGain: "1.000000" });
      expect(await total()).toBe("2.67");
      const profit = await readSackProfitability(w.companyId, { sackId: s.id });
      expect(profit.summary).toMatchObject({
        originalQuantity: 3,
        originalCost: "1.00",
        remainingQuantity: 2,
        remainingCost: "0.67",
        lossCost: "0.33",
        lostQuantity: 1,
        costOfGoodsSold: "0.00",
      });
      expect((await readSackProfitability(w.companyId, { sackId: s.id, locationId: f.otherId })).summary).toMatchObject(
        { originalQuantity: 2, originalCost: "0.67", remainingCost: "0.34" }
      );
      expect(await f.supplierBalance()).toBe(1);
    }));
  it("bulk rollback on a later invalid sack, two sacks of the same variant, shared-account transfer without JV", () =>
    withFactoryWorld(async (w) => {
      const f = await fixture(w),
        a = await f.make("A", "200", [item("Shirt", 200)]),
        b = await f.make("B", "60", [item("Shirt", 30)]);
      expect(a.batches[0].variantId).toBe(b.batches[0].variantId);
      const p = {
        companyId: w.companyId,
        idempotencyKey: w.tag + "-bulk",
        toLocationId: f.mainId,
        sacks: [
          { sackId: a.id, expectedVersion: a.version, mode: "all" },
          { sackId: b.id, expectedVersion: b.version + 1, mode: "all" },
        ],
      };
      const before = await f.stock(),
        counts = await f.counts();
      await expect(f.send(p)).rejects.toThrow(/changed/);
      expect(await f.stock()).toEqual(before);
      expect(await f.counts()).toEqual(counts);
      expect(((await getSackIntake(w.companyId, a.id)) as { version?: number } | null)?.version).toBe(a.version);
      const corrected = { ...p, sacks: [p.sacks[0], { ...p.sacks[1], expectedVersion: b.version }] };
      const result = await f.send(corrected);
      expect(result).toMatchObject({ movedQuantity: 230, movedValue: "260.000000" });
      expect(result.sacks.every((s) => s.voucherId === null)).toBe(true);
      expect((await f.counts()).vouchers).toBe(counts.vouchers);
      expect(await f.supplierBalance()).toBe(260);
      expect(await f.send({ ...corrected, sacks: [...corrected.sacks].reverse() })).toMatchObject({
        operationId: result.operationId,
        replayed: true,
      });
      for (const [sackId, quantity, value] of [
        [a.id, 200, "200.000000"],
        [b.id, 30, "60.000000"],
      ] as const) {
        const result = await readSackLocationInventory(w.companyId, {
          sackId: String(sackId),
          locationId: String(f.mainId),
        });
        expect(result.summary).toMatchObject({ availableQuantity: quantity, remainingValue: value });
      }
      const foreign = await w.one(
        "INSERT INTO companies(code,name,company_type,base_currency) VALUES($1::varchar,$1::text,'retail','USD') RETURNING id",
        [w.tag + "X"]
      );
      await expect(f.send({ ...corrected, companyId: foreign, idempotencyKey: w.tag + "-foreign" })).rejects.toThrow(
        /company changed/
      );
      await expect(previewSackOffload(foreign, { companyId: String(foreign), sackIds: String(a.id) })).rejects.toThrow(
        /not found/
      );
    }));
  it("carries fractional cents through three distinct journals; zero-cost and stale history are not silently posted", () =>
    withFactoryWorld(async (w) => {
      const f = await fixture(w),
        sack = await f.make("A", "1", [item("Small item", 3)]);
      const main = await f.distinctMainAccount();
      const booked: string[] = [];
      for (let i = 0; i < 3; i++) {
        const result = await f.send({
          companyId: w.companyId,
          idempotencyKey: w.tag + "-cent-" + i,
          toLocationId: f.mainId,
          sacks: [
            {
              sackId: sack.id,
              expectedVersion: sack.version + i,
              mode: "partial",
              lines: [{ variantId: sack.batches[0].variantId, quantity: 1 }],
            },
          ],
        });
        booked.push(result.sacks[0].bookedValue);
      }
      expect(booked).toEqual(["0.33", "0.34", "0.33"]);
      expect((await db.transaction((tx) => ledgerBalanceOf(tx, w.companyId, [main]))).toFixed(2)).toBe("1.00");
      expect(await f.supplierBalance()).toBe(1);
      const zero = await f.make("B", "0", [item("Free item", 2)]);
      const before = await f.counts();
      const result = await f.send({
        companyId: w.companyId,
        idempotencyKey: w.tag + "-zero",
        toLocationId: f.mainId,
        sacks: [{ sackId: zero.id, expectedVersion: zero.version, mode: "all" }],
      });
      expect(result).toMatchObject({ movedQuantity: 2, movedValue: "0.000000", sacks: [{ voucherId: null }] });
      expect((await f.counts()).vouchers).toBe(before.vouchers);
    }));
});
