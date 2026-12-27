/**
 * Phase 1 integration: real posted dispatch, reciprocal source reservation,
 * both-company membership and rollback-only accounting neutrality.
 */
import { describe, expect, it, vi } from "vitest";
import { db, type DbTransaction } from "../server/db";
import {
  loadingWithBales,
  postedTrip,
  dispatchBase,
  closedTrip,
  addCharge,
  ledger,
  financialPreview,
  finalizeTrip,
} from "./helpers/dispatchFlowFixture";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../server/services/security/databaseScopeRuntimeContext";
import { runWithCompanyRequestRuntimeContext } from "../server/services/security/companyRequestRuntimeContext";
import { registerFactoryRetailSackPairTx } from "../server/services/retail/retail-sack-custody/factoryRetailSackPair";
import { reserveFactorySackSourceTx } from "../server/services/retail/retail-sack-custody/reserveFactorySackSourceTx";
import { hasRetailSackClaimTx } from "../server/services/factory/hasRetailSackClaimTx";
import {
  assertSackReferenceUnclaimedTx,
  lockSackReceiptNamespaceTx,
} from "../server/services/retail/retail-sack-custody/retailSackReceiptReferenceGuard";
import { beginRetailSupplierPurchaseOperation } from "../server/services/retail/retail-supplier-purchase/beginRetailSupplierPurchaseOperation";
import { postRetailSupplierPurchase } from "../server/services/retail/retail-supplier-purchase/retailSupplierPurchaseService";
import { parseRetailSupplierPurchase } from "../server/services/retail/retail-supplier-purchase/parseRetailSupplierPurchase";
import {
  discardSackIntakeDraft,
  getSackIntake,
  saveSackIntakeDraft,
} from "../server/services/retail/retailSackIntakeDraft";
import { readPendingSackControl } from "../server/services/retail/readPendingSackControl";
import { confirmSackIntake } from "../server/services/retail/confirm-sack-intake/confirmSackIntake";
import { checkFactorySackProfitLabels } from "./helpers/factorySackProfitLabelChecks";
import { checkPairedSackCash } from "./helpers/factorySackPairedCashChecks";
import { checkFactorySackRetailSale } from "./helpers/factorySackRetailSaleChecks";
import { readFactorySackTripReconciliation } from "../server/services/retail/readFactorySackTripReconciliation";

import {
  previewFactorySackTripCorrection,
  reverseFactorySackTrip,
} from "../server/services/retail/reverse-sack-trip/reverseFactorySackTrip";
import { verifiedCommercialCreditsTx } from "../server/services/retail/retail-sack-custody/factorySackCommercialCreditEvidence";
import { readFactorySackSourceTx } from "../server/services/retail/retail-sack-custody/readFactorySackSourceTx";
import {
  buildFactoryCustomerStatement,
  withRunningBalances,
} from "../server/services/factory/customers-core/statementRows";
import { finalizeCombinedInvoiceTx } from "../server/services/factory/customer-orders/loading-dispatch-combined-invoice/loadingDispatchCombinedInvoiceService";
import { defined } from "@shared/defined";

async function inPair<T>(
  w: FactoryWorld,
  retailCompanyId: number,
  work: (tx: DbTransaction) => Promise<T>,
  authorized = true
) {
  const secondary = authorized ? [retailCompanyId] : [];
  return runWithCompanyRequestRuntimeContext(
    {
      userId: w.userId,
      companyId: w.companyId,
      authorizedCompanyIds: secondary,
      role: "Admin",
      method: "POST",
      path: "/test/retail-sack-source",
      developerBypass: false,
    },
    () =>
      runWithDatabaseScopeRuntimeContext(
        createTenantDatabaseScope(w.companyId, secondary, "authorized-companies"),
        () => db.transaction(work)
      )
  );
}

describe("Factory to Retail sack source persistence", () => {
  it.each([false, true])("binds physical bale once and confirms exact payable (charges: %s)", (charged) =>
    withFactoryWorld(async (w) => {
      const { customerId, orderId, bales } = await loadingWithBales(w, ["200.00"]);
      const createPosted = async () => {
        if (!charged) return postedTrip(w, orderId, [bales[0].reference]);
        const dispatchId = await closedTrip(w, orderId, [bales[0].reference]);
        const chargeAccount = await ledger(w, "CH", "Income");
        const discountAccount = await ledger(w, "DISC", "Expense");
        const expenseAccount = await ledger(w, "EXP", "Expense");
        const offsetAccount = await ledger(w, "PAY", "Liability");
        for (const charge of [
          {
            kind: "BILLABLE",
            name: "Freight",
            amount: "30.01",
            ledgerAccountId: chargeAccount,
            erpChargeType: "freight",
          },
          { kind: "DISCOUNT", name: "Discount", amount: "10.01", ledgerAccountId: discountAccount },
          {
            kind: "INTERNAL",
            name: "Internal handling",
            amount: "99.00",
            ledgerAccountId: expenseAccount,
            offsetLedgerAccountId: offsetAccount,
          },
        ])
          expect((await addCharge(w, orderId, dispatchId, charge)).status).toBe(201);
        const preview = await financialPreview(w, orderId, dispatchId);
        const res = await finalizeTrip(w, orderId, dispatchId, {
          confirm: true,
          sourceFingerprint: defined(preview.source, "preview.source").sourceFingerprint,
          chargeFingerprint: preview.chargeFingerprint,
        });
        expect(res.status).toBe(200);
        return { dispatchId, posting: res.body, preview };
      };
      const { dispatchId, posting, preview } = await createPosted();
      const payableCost = charged ? "220.00" : "200.00";
      const retailCompanyId = await w.one(
        "INSERT INTO companies (code,name,company_type,base_currency) VALUES ($1::varchar,$1::text,'retail','USD') RETURNING id",
        [w.tag + "RT"]
      );
      const supplierId = await w.one(
        "INSERT INTO suppliers (company_id,code,legal_name,email) VALUES ($1,$2,'Factory supplier','') RETURNING id",
        [retailCompanyId, w.tag + "SUP"]
      );
      const receivingLocationId = await w.one(
        "INSERT INTO locations (company_id,code,name) VALUES ($1,$2,'Retail receiving') RETURNING id",
        [retailCompanyId, w.tag + "REC"]
      );
      await w.q("INSERT INTO user_company_roles (user_id,company_id,role) VALUES ($1,$2,'Admin')", [
        w.userId,
        retailCompanyId,
      ]);
      const pair = { factoryCompanyId: w.companyId, retailCompanyId, customerId, supplierId };
      const input = {
        ...pair,
        receivingLocationId,
        orderId,
        dispatchId,
        baleId: bales[0].baleId,
        expectedRevision: Number(posting.revision),
        expectedSourceFingerprint: defined(preview.source, "preview.source").sourceFingerprint,
        expectedPayableCost: payableCost,
      };

      await expect(
        inPair(w, retailCompanyId, (tx) => registerFactoryRetailSackPairTx(tx, pair), false)
      ).rejects.toThrow(/independently authorized/);
      await expect(inPair(w, retailCompanyId, (tx) => reserveFactorySackSourceTx(tx, input))).rejects.toThrow(
        /No approved/
      );
      await w.q("UPDATE user_company_roles SET role='View Only' WHERE user_id=$1 AND company_id=$2", [
        w.userId,
        retailCompanyId,
      ]);
      await expect(inPair(w, retailCompanyId, (tx) => registerFactoryRetailSackPairTx(tx, pair))).rejects.toThrow(
        /Administrative membership/
      );
      await w.q("UPDATE user_company_roles SET role='Admin' WHERE user_id=$1 AND company_id=$2", [
        w.userId,
        retailCompanyId,
      ]);
      const mapping = await inPair(w, retailCompanyId, (tx) => registerFactoryRetailSackPairTx(tx, pair));
      await expect(
        inPair(w, retailCompanyId, (tx) => registerFactoryRetailSackPairTx(tx, pair))
      ).resolves.toMatchObject({ mappingId: mapping.mappingId });
      await expect(
        inPair(w, retailCompanyId, (tx) =>
          reserveFactorySackSourceTx(tx, {
            ...input,
            expectedSourceFingerprint: "0".repeat(64),
          })
        )
      ).rejects.toThrow(/source changed/);
      if (charged) {
        await expect(
          inPair(w, retailCompanyId, (tx) =>
            reserveFactorySackSourceTx(tx, { ...input, expectedPayableCost: undefined })
          )
        ).rejects.toThrow(/Review the allocated/);
        await expect(
          inPair(w, retailCompanyId, (tx) =>
            reserveFactorySackSourceTx(tx, { ...input, expectedPayableCost: "200.00" })
          )
        ).rejects.toThrow(/payable changed/);
      }
      // An already received external sack cannot also become a source claim.
      const priorReceipt = await w.one(
        "INSERT INTO retail_stock_operations (company_id,operation_type,idempotency_key,created_by,metadata) VALUES ($1,'supplier_purchase',$2,$3,$4::jsonb) RETURNING id",
        [
          retailCompanyId,
          w.tag + "-legacy",
          w.userId,
          JSON.stringify({ sackReference: bales[0].reference.toLowerCase() }),
        ]
      );
      await expect(inPair(w, retailCompanyId, (tx) => reserveFactorySackSourceTx(tx, input))).rejects.toThrow(
        /already received through ordinary supplier import/
      );
      await w.q("DELETE FROM retail_stock_operations WHERE id=$1", [priorReceipt]);
      const first = await inPair(w, retailCompanyId, (tx) => reserveFactorySackSourceTx(tx, input));
      expect(first).toMatchObject({
        mappingId: mapping.mappingId,
        goodsCost: "200.00",
        payableCost,
        baleReference: bales[0].reference,
        replayed: false,
      });
      const reconcile = () =>
        inPair(w, retailCompanyId, () => readFactorySackTripReconciliation({ ...pair, orderId, dispatchId }));
      await expect(reconcile()).resolves.toMatchObject({
        expectedFactoryReceivable: payableCost,
        confirmedRetailPayables: "0.00",
        unreceivedValue: payableCost,
        reservedCount: 1,
        confirmedCount: 0,
        allReceiptsReconciled: false,
        settlementReconciled: true,
      });
      const replay = await inPair(w, retailCompanyId, (tx) => reserveFactorySackSourceTx(tx, input));
      expect(replay).toMatchObject({
        sourceClaimId: first.sourceClaimId,
        destinationReservationId: first.destinationReservationId,
        replayed: true,
      });
      const otherLocationId = await w.one(
        "INSERT INTO locations (company_id,code,name) VALUES ($1,$2,'Other receiving') RETURNING id",
        [retailCompanyId, w.tag + "ALT"]
      );
      await expect(
        inPair(w, retailCompanyId, (tx) =>
          reserveFactorySackSourceTx(tx, {
            ...input,
            receivingLocationId: otherLocationId,
          })
        )
      ).rejects.toThrow(/different receipt evidence/);
      const parsed = parseRetailSupplierPurchase({
        idempotencyKey: w.tag + "-ordinary-receipt",
        supplierId,
        locationId: receivingLocationId,
        invoiceReference: w.tag + "-invoice",
        sackReference: bales[0].reference.toLowerCase(),
        invoiceDate: "2026-06-01",
        lines: [
          { rowNumber: 2, name: "Example", category: "Clothing", quantity: 1, costPrice: 200, sellingPrice: 250 },
        ],
      });
      await expect(
        inPair(w, retailCompanyId, (tx) =>
          beginRetailSupplierPurchaseOperation(parsed, tx, retailCompanyId, { userId: w.userId })
        )
      ).rejects.toThrow(/already reserved/);
      await expect(
        inPair(w, retailCompanyId, async (tx) => {
          await lockSackReceiptNamespaceTx(tx, retailCompanyId);
          await assertSackReferenceUnclaimedTx(tx, retailCompanyId, "Unrelated reference", "ordinary-receipt");
        })
      ).resolves.toBeUndefined();
      const rows = await w.q<{
        id: number;
        company_id: number;
        operation_type: string;
        metadata: Record<string, unknown>;
      }>("SELECT id,company_id,operation_type,metadata FROM retail_stock_operations WHERE id IN ($1,$2)", [
        first.sourceClaimId,
        first.destinationReservationId,
      ]);
      expect(rows).toHaveLength(2);
      expect(rows.find((row) => row.id === first.sourceClaimId)?.metadata.destinationReservationId).toBe(
        first.destinationReservationId
      );
      expect(rows.find((row) => row.id === first.destinationReservationId)?.metadata.sourceClaimId).toBe(
        first.sourceClaimId
      );
      expect(await inPair(w, retailCompanyId, (tx) => hasRetailSackClaimTx(tx, w.companyId, first.financialId))).toBe(
        true
      );
      expect((await w.q("SELECT COUNT(*)::int AS n FROM vouchers WHERE company_id=$1", [retailCompanyId]))[0].n).toBe(
        0
      );
      expect(
        (await w.q("SELECT COUNT(*)::int AS n FROM retail_variant_inventory WHERE company_id=$1", [retailCompanyId]))[0]
          .n
      ).toBe(0);
      const intake = await saveSackIntakeDraft(retailCompanyId, w.userId, {
        sourceType: "factory",
        idempotencyKey: w.tag + "-factory-confirm",
        reservationId: first.destinationReservationId,
      });
      expect(intake).toMatchObject({ totalCost: payableCost });
      // An opening balance can already include this physical bale, even when
      // the supplier has no current vouchers. Never create a second payable.
      const attempt = () =>
        inPair(w, retailCompanyId, async () =>
          confirmSackIntake(
            retailCompanyId,
            intake.operationId,
            { userId: w.userId },
            { expectedVersion: 0, confirmNewPayable: true }
          )
        );
      await w.q("UPDATE suppliers SET opening_balance=200 WHERE company_id=$1 AND id=$2", [
        retailCompanyId,
        supplierId,
      ]);
      await expect(attempt()).rejects.toThrow(/opening balance requires source reconciliation/);
      await w.q("UPDATE suppliers SET opening_balance=0 WHERE company_id=$1 AND id=$2", [retailCompanyId, supplierId]);
      await w.q(
        "UPDATE retail_stock_operations SET metadata=jsonb_set(metadata,'{currency}',to_jsonb('EUR'::text)) WHERE company_id=$1 AND id=$2",
        [retailCompanyId, intake.operationId]
      );
      await expect(attempt()).rejects.toThrow(/currency and rate/);
      await w.q(
        "UPDATE retail_stock_operations SET metadata=jsonb_set(metadata,'{currency}',to_jsonb('USD'::text)) WHERE company_id=$1 AND id=$2",
        [retailCompanyId, intake.operationId]
      );
      expect((await w.q("SELECT COUNT(*)::int AS n FROM vouchers WHERE company_id=$1", [retailCompanyId]))[0].n).toBe(
        0
      );
      expect(
        (
          await w.q("SELECT metadata->>'status' AS status FROM retail_stock_operations WHERE company_id=$1 AND id=$2", [
            retailCompanyId,
            intake.operationId,
          ])
        )[0].status
      ).toBe("draft");
      const confirm = (body: unknown) =>
        inPair(w, retailCompanyId, () =>
          confirmSackIntake(retailCompanyId, intake.operationId, { userId: w.userId }, body)
        );
      let receiptRequest:
        | { expectedVersion: number; confirmNewPayable: true }
        | { expectedVersion: number; adoptPayableVoucherId: number; confirmExistingPayable: true } = {
        expectedVersion: 0,
        confirmNewPayable: true,
      };
      if (charged) {
        // Book one source invoice before the physical receipt. Its asset and
        // liability already exist, but no item or received sack yet exists.
        const booked = await confirm({ expectedVersion: 0, bookSourcePayable: true });
        expect(booked).toMatchObject({ status: "awaiting_receipt", version: 1, replayed: false });
        const voucherId = Number((booked as Record<string, unknown>).voucherId);
        expect(voucherId).toBeGreaterThan(0);
        const bookedFields = booked as Record<string, unknown>;
        await expect(
          postRetailSupplierPurchase(
            retailCompanyId,
            { userId: w.userId },
            {
              ...parsed.input,
              idempotencyKey: w.tag + "-booked-import",
              invoiceReference: String(bookedFields.invoiceReference).toLowerCase(),
              invoiceDate: bookedFields.invoiceDate,
              sackReference: undefined,
            }
          )
        ).rejects.toThrow(/already (?:booked|received) through .*sack/i);

        await expect(confirm({ expectedVersion: 0, bookSourcePayable: true })).resolves.toMatchObject({
          voucherId,
          replayed: true,
        });
        await expect(getSackIntake(retailCompanyId, intake.operationId)).resolves.toMatchObject({
          existingPayableVoucherId: voucherId,
        });
        await expect(readPendingSackControl(db, retailCompanyId)).resolves.toMatchObject({
          expected: payableCost,
          ledger: payableCost,
          reconciled: true,
        });
        await expect(
          discardSackIntakeDraft(retailCompanyId, intake.operationId, w.userId, { expectedVersion: 1 })
        ).rejects.toThrow(/Only unposted/);
        await expect(confirm({ expectedVersion: 1, confirmNewPayable: true })).rejects.toThrow(/already booked/);
        await expect(
          confirm({ expectedVersion: 1, adoptPayableVoucherId: voucherId + 1, confirmExistingPayable: true })
        ).rejects.toThrow(/already booked|not the original/);
        receiptRequest = { expectedVersion: 1, adoptPayableVoucherId: voucherId, confirmExistingPayable: true };
      }
      // A first confirmation returns the saved receipt metadata, voucher and version included.
      const confirmed = (await confirm(receiptRequest)) as Awaited<ReturnType<typeof confirm>> & {
        voucherId: number;
        version: number;
      };
      await expect(confirm(receiptRequest)).resolves.toMatchObject({ replayed: true });
      expect(confirmed).toMatchObject({ status: "pending", receiptKind: "factory", baseTotal: payableCost + "0000" });
      const [actual] = await w.q(
        "SELECT SUM(ve.credit_amount-ve.debit_amount)::text AS balance FROM vouchers v JOIN voucher_entries ve ON ve.voucher_id=v.id AND ve.company_id=v.company_id WHERE v.company_id=$1 AND ve.supplier_id=$2 AND v.deleted_at IS NULL AND NOT COALESCE(v.optional,FALSE)",
        [retailCompanyId, supplierId]
      );
      expect(Number(actual.balance)).toBe(Number(payableCost));
      await expect(reconcile()).resolves.toMatchObject({
        expectedFactoryReceivable: payableCost,
        confirmedRetailPayables: payableCost,
        unreceivedValue: "0.00",
        reservedCount: 1,
        confirmedCount: 1,
        allReceiptsReconciled: true,
        settlementReconciled: true,
        lines: [
          {
            baleId: bales[0].baleId,
            status: "confirmed",
            receiptId: intake.operationId,
            voucherId: confirmed.voucherId,
          },
        ],
      });
      expect(
        (
          await w.q("SELECT COUNT(*)::int AS n FROM vouchers WHERE company_id=$1 AND voucher_number=$2", [
            retailCompanyId,
            `RETAIL-SACK-${intake.operationId}`,
          ])
        )[0].n
      ).toBe(1);
      expect(
        (await w.q("SELECT COUNT(*)::int AS n FROM retail_variant_inventory WHERE company_id=$1", [retailCompanyId]))[0]
          .n
      ).toBe(0);
      expect(confirmed).toMatchObject({ baleType: "Mixed Rags", articleCode: "ART-A" });
      if (!charged) {
        await checkFactorySackProfitLabels(
          w,
          retailCompanyId,
          intake.operationId,
          first.destinationReservationId,
          first.sourceClaimId
        );
        await checkFactorySackRetailSale(
          w,
          retailCompanyId,
          intake.operationId,
          receivingLocationId,
          otherLocationId,
          Number(confirmed.version)
        );
      }
      await checkPairedSackCash(w, retailCompanyId, intake.operationId, supplierId, payableCost);
      const reversed = await w.agent
        .post(`${dispatchBase(orderId)}/${dispatchId}/financial-reverse`)
        .send({ confirm: true, reason: "Reverse after Retail reservation" });
      expect([reversed.status, reversed.body.code]).toEqual([409, "TRIP_RETAIL_SACK_CLAIMED"]);
    })
  );

  it("allocates posted original loading charges across signed trucks once", () =>
    withFactoryWorld(async (w) => {
      const { orderId, bales } = await loadingWithBales(w, ["100.00", "200.00"]);
      const chargeLedger = await ledger(w, "FREIGHT", "Income");
      await w.q(
        "INSERT INTO customer_order_charges (order_id,name,amount,charge_type,ledger_account_id) VALUES ($1,'Order freight',10,'FREIGHT',$2)",
        [orderId, chargeLedger]
      );
      const dispatchId = await closedTrip(w, orderId, [bales[0].reference]);
      const fee = await ledger(w, "FEE", "Income"),
        discount = await ledger(w, "DISC", "Expense");
      const internal = await ledger(w, "HAND", "Expense"),
        offset = await ledger(w, "OFFSET", "Liability");
      for (const charge of [
        { kind: "BILLABLE", name: "Trip handling", amount: "10.00", ledgerAccountId: fee, erpChargeType: "freight" },
        { kind: "DISCOUNT", name: "Contract discount", amount: "10.00", ledgerAccountId: discount },
        {
          kind: "INTERNAL",
          name: "Factory expenses",
          amount: "17.00",
          ledgerAccountId: internal,
          offsetLedgerAccountId: offset,
        },
      ])
        expect((await addCharge(w, orderId, dispatchId, charge)).status).toBe(201);
      const firstPreview = await financialPreview(w, orderId, dispatchId);
      const firstPost = await finalizeTrip(w, orderId, dispatchId, {
        confirm: true,
        sourceFingerprint: defined(firstPreview.source, "firstPreview.source").sourceFingerprint,
        chargeFingerprint: firstPreview.chargeFingerprint,
      });
      expect(firstPost.status).toBe(200);
      const first = { dispatchId };
      const second = await postedTrip(w, orderId, [bales[1].reference]);
      const orderScope = { companyId: w.companyId, orderId, userId: w.userId, username: w.username };
      const read = (dispatchId: number, baleId: number) =>
        db.transaction((tx) => readFactorySackSourceTx(tx, { ...orderScope, dispatchId }, baleId));
      await expect(read(first.dispatchId, bales[0].baleId)).rejects.toThrow(/Finalize the combined Factory invoice/);
      const url = dispatchBase(orderId) + "/order-reconciliation";
      const preview = await w.agent.get(url);
      expect(preview.status, JSON.stringify(preview.body)).toBe(200);
      expect(preview.body.ready, JSON.stringify(preview.body.blockingReasons)).toBe(true);
      const approve = await w.agent.post(url + "/approve").send({
        confirm: true,
        reason: "All signed truck receipts have been reviewed",
        expectedFingerprint: preview.body.fingerprint,
      });
      expect(approve.status, JSON.stringify(approve.body)).toBe(200);
      const invoice = await db.transaction((tx) =>
        finalizeCombinedInvoiceTx(
          tx,
          { ...orderScope, postingDate: "2026-06-01", reason: "Charge allocation fixture" },
          preview.body.fingerprint
        )
      );
      expect(invoice.invoiceTotal).toBe("310.00");
      const a = await read(first.dispatchId, bales[0].baleId);
      const b = await read(second.dispatchId, bales[1].baleId);
      expect(a).toMatchObject({
        goodsCost: "100.00",
        orderChargeCost: "3.33",
        billableChargeCost: "13.33",
        discountCost: "10.00",
        payableCost: "103.33",
      });
      expect(b).toMatchObject({
        goodsCost: "200.00",
        orderChargeCost: "6.67",
        billableChargeCost: "6.67",
        payableCost: "206.67",
        orderChargeFingerprint: a.orderChargeFingerprint,
      });
      expect(a.orderChargeFingerprint).toMatch(/^[a-f0-9]{64}$/);
      const retailCompanyId = await w.one(
        "INSERT INTO companies(code,name,company_type,base_currency) VALUES ($1::varchar,$1::text,'retail','USD') RETURNING id",
        [w.tag + "RC"]
      );
      const supplierId = await w.one(
        "INSERT INTO suppliers(company_id,code,legal_name,email) VALUES ($1,$2,'Dispatch supplier','') RETURNING id",
        [retailCompanyId, w.tag + "V"]
      );
      const receivingLocationId = await w.one(
        "INSERT INTO locations(company_id,code,name) VALUES ($1,$2,'Receiving') RETURNING id",
        [retailCompanyId, w.tag + "R"]
      );
      await w.q("INSERT INTO user_company_roles(user_id,company_id,role) VALUES ($1,$2,'Owner')", [
        w.userId,
        retailCompanyId,
      ]);
      await w.setRole("Owner");
      const runRetail = <T>(f: (tx: DbTransaction) => Promise<T>) =>
        runWithCompanyRequestRuntimeContext(
          {
            userId: w.userId,
            companyId: retailCompanyId,
            authorizedCompanyIds: [w.companyId],
            role: "Owner",
            method: "POST",
            path: "/test/sack-return",
            developerBypass: false,
          },
          () =>
            runWithDatabaseScopeRuntimeContext(
              createTenantDatabaseScope(retailCompanyId, [w.companyId], "authorized-companies"),
              () => db.transaction(f)
            )
        );
      const pair = { retailCompanyId, factoryCompanyId: w.companyId, supplierId, customerId: a.customerId };
      const reservation = await runRetail(async (tx) => {
        await registerFactoryRetailSackPairTx(tx, pair);
        return reserveFactorySackSourceTx(tx, {
          ...pair,
          receivingLocationId,
          orderId,
          dispatchId,
          baleId: a.baleId,
          expectedSourceFingerprint: a.sourceFingerprint,
          expectedPayableCost: a.payableCost,
          expectedRevision: a.revision,
          expectedOrderChargeFingerprint: a.orderChargeFingerprint,
        });
      });
      const draft = await runRetail(() =>
        saveSackIntakeDraft(retailCompanyId, w.userId, {
          sourceType: "factory",
          reservationId: reservation.destinationReservationId,
          idempotencyKey: w.tag + "-return",
        })
      );
      await runRetail(() =>
        confirmSackIntake(
          retailCompanyId,
          draft.operationId,
          { userId: w.userId },
          { expectedVersion: 0, confirmNewPayable: true }
        )
      );
      vi.stubEnv("RETAIL_SACK_REVERSAL_ENABLED", "true");
      try {
        const review = await runRetail(() => previewFactorySackTripCorrection(retailCompanyId, draft.operationId));
        expect(review.blockers).toEqual([]);
        const request = {
          requestKey: crypto.randomUUID(),
          reviewFingerprint: review.reviewFingerprint,
          reason: "Entire first truck commercially returned",
          confirmAllReceipts: true,
          confirmFactoryReversal: true,
        };
        await expect(
          runRetail(() => reverseFactorySackTrip(retailCompanyId, draft.operationId, request))
        ).resolves.toMatchObject({ replayed: false });
        await expect(
          runRetail(() => reverseFactorySackTrip(retailCompanyId, draft.operationId, request))
        ).resolves.toMatchObject({ replayed: true });
        const [credit] = await w.q("SELECT id FROM vouchers WHERE company_id=$1 AND voucher_number=$2", [
          w.companyId,
          `FDSACK-CR-${a.financialId}-${a.revision}`,
        ]);
        const impacts = await w.q(
          "SELECT ledger_account_id AS ledger,customer_id AS customer,debit_amount::text AS debit,credit_amount::text AS credit FROM voucher_entries WHERE company_id=$1 AND voucher_id=$2",
          [w.companyId, credit.id]
        );
        expect(impacts.filter((e) => e.customer === a.customerId).reduce((n, e) => n + Number(e.credit), 0)).toBe(
          103.33
        );
        expect(impacts.find((e) => e.ledger === chargeLedger)?.debit).toBe("3.33");
        expect(impacts.find((e) => e.ledger === fee)?.debit).toBe("10.00");
        expect(impacts.find((e) => e.ledger === discount)?.credit).toBe("10.00");
        expect(impacts.some((e) => e.ledger === internal || e.ledger === offset)).toBe(false);
        const [customer] = await w.q(
          "SELECT SUM(e.debit_amount-e.credit_amount)::text AS balance FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id AND v.company_id=e.company_id WHERE e.company_id=$1 AND e.customer_id=$2 AND v.deleted_at IS NULL AND NOT COALESCE(v.optional,false)",
          [w.companyId, a.customerId]
        );
        expect(Number(customer.balance)).toBe(206.67);
        const statement = await inPair(w, retailCompanyId, () =>
          buildFactoryCustomerStatement(w.companyId, a.customerId)
        );
        expect(statement.ledgerClosing.toFixed(2)).toBe("206.67");
        expect(statement.notInLedgerTotal.toFixed(2)).toBe("0.00");
        expect(withRunningBalances(statement).at(-1)?.combined.toFixed(2)).toBe("206.67");
        expect(
          statement.rows
            .filter((row) => row.referenceId === credit.id && row._fromVoucher)
            .reduce((sum, row) => sum + Number(row.creditAmount) - Number(row.debitAmount), 0)
        ).toBe(103.33);
        await expect(
          runRetail((tx) =>
            verifiedCommercialCreditsTx(tx, {
              ...pair,
              orderId,
              dispatchId,
              financialId: a.financialId,
              revision: a.revision,
              sourceFingerprint: a.sourceFingerprint,
            })
          )
        ).resolves.toContain(credit.id);
        await expect(read(first.dispatchId, a.baleId)).rejects.toThrow(/commercial credit/);
        await expect(read(second.dispatchId, b.baleId)).resolves.toMatchObject({ payableCost: "206.67" });
      } finally {
        vi.unstubAllEnvs();
      }
    }));
});
