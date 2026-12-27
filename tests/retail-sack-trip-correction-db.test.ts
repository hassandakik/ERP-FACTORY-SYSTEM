import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { db } from "../server/db";
import { registerFactoryRetailSackPairTx } from "../server/services/retail/retail-sack-custody/factoryRetailSackPair";
import { reserveFactorySackSourceTx } from "../server/services/retail/retail-sack-custody/reserveFactorySackSourceTx";
import { findFactorySackCandidates } from "../server/services/retail/factorySackIntakeLink";
import { saveSackIntakeDraft } from "../server/services/retail/retailSackIntakeDraft";
import { verifiedCommercialCreditsTx } from "../server/services/retail/retail-sack-custody/factorySackCommercialCreditEvidence";
import { confirmSackIntake } from "../server/services/retail/confirm-sack-intake/confirmSackIntake";
import {
  previewFactorySackTripCorrection,
  reverseFactorySackTrip,
} from "../server/services/retail/reverse-sack-trip/reverseFactorySackTrip";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../server/services/security/databaseScopeRuntimeContext";
import { runWithCompanyRequestRuntimeContext } from "../server/services/security/companyRequestRuntimeContext";
import { finalizeCombinedInvoiceTx } from "../server/services/factory/customer-orders/loading-dispatch-combined-invoice/loadingDispatchCombinedInvoiceService";
import {
  dispatchBase,
  financialPreview,
  finalizeTrip,
  loadingWithBales,
  postedTrip,
} from "./helpers/dispatchFlowFixture";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { defined } from "@shared/defined";

describe("linked Factory/Retail correction", () => {
  it.each([false, true])(
    "atomically corrects two distinct bills and preserves the other dispatch (consolidated: %s)",
    (combined) =>
      withFactoryWorld(async (w) => {
        vi.stubEnv("RETAIL_SACK_REVERSAL_ENABLED", "true");
        try {
          const prices = combined ? ["100.00", "200.00", "50.00"] : ["100.00", "200.00"];
          const { orderId, customerId, bales } = await loadingWithBales(w, prices);
          const trip = await postedTrip(
            w,
            orderId,
            bales.slice(0, 2).map((b) => b.reference)
          );
          const otherTrip = combined ? await postedTrip(w, orderId, [bales[2].reference]) : null;
          if (otherTrip) {
            const url = dispatchBase(orderId) + "/order-reconciliation";
            const review = await w.agent.get(url);
            expect(review.body.ready).toBe(true);
            const approval = await w.agent.post(url + "/approve").send({
              confirm: true,
              reason: "Review both dispatches before billing",
              expectedFingerprint: review.body.fingerprint,
            });
            expect(approval.status).toBe(200);
            const invoice = await db.transaction((tx) =>
              finalizeCombinedInvoiceTx(
                tx,
                {
                  companyId: w.companyId,
                  orderId,
                  userId: w.userId,
                  username: w.username,
                  postingDate: "2026-06-01",
                  reason: "Post both signed trucks",
                },
                review.body.fingerprint
              )
            );
            expect(invoice.invoiceTotal).toBe("350.00");
          }
          const retail = await w.one(
            "INSERT INTO companies(code,name,company_type,base_currency) VALUES($1::varchar,$1::text,'retail','USD') RETURNING id",
            [w.tag + "RT"]
          );
          const supplierId = await w.one(
            "INSERT INTO suppliers(company_id,code,legal_name,email) VALUES($1,$2,'Factory','') RETURNING id",
            [retail, w.tag + "SUP"]
          );
          const receivingLocationId = await w.one(
            "INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Receiving') RETURNING id",
            [retail, w.tag + "LOC"]
          );
          await w.q("INSERT INTO user_company_roles(user_id,company_id,role) VALUES($1,$2,'Owner')", [
            w.userId,
            retail,
          ]);
          const pair = {
            factoryCompanyId: w.companyId,
            retailCompanyId: retail,
            customerId,
            supplierId,
          };
          const run = <T>(work: () => Promise<T>) =>
            runWithCompanyRequestRuntimeContext(
              {
                userId: w.userId,
                companyId: retail,
                authorizedCompanyIds: [w.companyId],
                role: "Owner",
                method: "POST",
                path: "/test/retail-sack-trip-correction",
                developerBypass: false,
              },
              () =>
                runWithDatabaseScopeRuntimeContext(
                  createTenantDatabaseScope(retail, [w.companyId], "authorized-companies"),
                  work
                )
            );
          await run(() => db.transaction((tx) => registerFactoryRetailSackPairTx(tx, pair)));
          async function receive(
            index: number,
            revision: number,
            sourceFingerprint: string,
            bookOnly = false,
            dispatchId = trip.dispatchId
          ) {
            const reservation = await run(() =>
              db.transaction((tx) =>
                reserveFactorySackSourceTx(tx, {
                  ...pair,
                  orderId,
                  dispatchId,
                  baleId: bales[index].baleId,
                  receivingLocationId,
                  expectedRevision: revision,
                  expectedSourceFingerprint: sourceFingerprint,
                  expectedPayableCost: prices[index],
                })
              )
            );
            const draft = await run(() =>
              saveSackIntakeDraft(retail, w.userId, {
                sourceType: "factory",
                reservationId: reservation.destinationReservationId,
                idempotencyKey: w.tag + "-" + index + "-" + revision + "-receive",
              })
            );
            await run(() =>
              confirmSackIntake(
                retail,
                draft.operationId,
                { userId: w.userId },
                bookOnly
                  ? { expectedVersion: 0, bookSourcePayable: true }
                  : { expectedVersion: 0, confirmNewPayable: true }
              )
            );
            return draft.operationId;
          }
          const first = await receive(
            0,
            Number(trip.posting.revision),
            defined(trip.preview.source, "trip.preview.source").sourceFingerprint
          );
          const preview = () => run(() => previewFactorySackTripCorrection(retail, first));
          await expect(preview()).rejects.toThrow(/both companies/);
          await w.q("UPDATE user_company_roles SET role='Owner' WHERE user_id=$1 AND company_id=$2", [
            w.userId,
            w.companyId,
          ]);
          const early = await preview();
          const second = await receive(
            1,
            Number(trip.posting.revision),
            defined(trip.preview.source, "trip.preview.source").sourceFingerprint,
            true
          );
          const input = {
            reason: "Cancel both receipts for the returned truck",
            requestKey: randomUUID(),
            confirmAllReceipts: true,
            confirmFactoryReversal: true,
          };
          const reverse = (reviewFingerprint: string) =>
            run(() =>
              reverseFactorySackTrip(retail, first, {
                ...input,
                reviewFingerprint,
              })
            );
          await expect(reverse(early.reviewFingerprint)).rejects.toThrow(/changed/);
          const review = await preview();
          expect(review).toMatchObject({
            factoryStatus: combined ? "CONSOLIDATED" : "POSTED",
            totalBales: 2,
            factoryReceivable: "300.00",
            retailPayable: "300.00",
            blockers: [],
          });
          const correction = await reverse(review.reviewFingerprint);
          expect(await reverse(review.reviewFingerprint)).toEqual({
            ...correction,
            replayed: true,
          });
          const sources = await w.q(
            "SELECT operation_type,metadata FROM retail_stock_operations WHERE id IN ($1,$2) ORDER BY id",
            [first, second]
          );
          expect(sources.map((x) => x.metadata)).toEqual([
            expect.objectContaining({
              status: "reversed",
              tripCorrectionId: correction.correctionId,
            }),
            expect.objectContaining({
              status: "reversed",
              tripCorrectionId: correction.correctionId,
            }),
          ]);
          expect(
            await w.q(
              "SELECT id FROM retail_stock_operations WHERE metadata->>'tripCorrectionId'=$1 AND operation_type IN ('sack_claim_reversed','sack_reservation_reversed')",
              [String(correction.correctionId)]
            )
          ).toHaveLength(4);
          const liability = async () =>
            Number(
              (
                await w.q(
                  "SELECT COALESCE(SUM(credit_amount-debit_amount),0)::text AS total FROM voucher_entries WHERE company_id=$1 AND supplier_id=$2",
                  [retail, supplierId]
                )
              )[0].total
            );
          expect(await liability()).toBe(0);
          if (otherTrip) {
            const customer = await w.q(
              "SELECT SUM(debit_amount-credit_amount)::text AS open FROM voucher_entries WHERE company_id=$1 AND customer_id=$2",
              [w.companyId, customerId]
            );
            expect(Number(customer[0].open)).toBe(50);
            const credits = await w.q<{ metadata: { voucherId?: unknown } }>(
              "SELECT metadata FROM retail_stock_operations WHERE company_id=$1 AND operation_type='sack_combined_trip_credit'",
              [w.companyId]
            );
            expect(credits.map((c) => c.metadata)).toEqual([
              expect.objectContaining({
                correctionId: correction.correctionId,
                amount: "300.00",
              }),
            ]);
            const last = await receive(
              2,
              Number(otherTrip.posting.revision),
              defined(otherTrip.preview.source, "otherTrip.preview.source").sourceFingerprint,
              false,
              otherTrip.dispatchId
            );
            const remaining = await run(() => previewFactorySackTripCorrection(retail, last));
            expect(remaining.factoryReceivable).toBe("50.00");
            const lastCorrection = await run(() =>
              reverseFactorySackTrip(retail, last, {
                ...input,
                requestKey: randomUUID(),
                reviewFingerprint: remaining.reviewFingerprint,
              })
            );
            const secondCredit = await w.one(
              "SELECT (metadata->>'voucherId')::int AS id FROM retail_stock_operations WHERE company_id=$1 AND operation_type='sack_combined_trip_credit' AND metadata->>'correctionId'=$2",
              [w.companyId, String(lastCorrection.correctionId)]
            );
            const firstCredit = Number(credits[0].metadata.voucherId);
            expect(secondCredit).not.toBe(firstCredit);
            const readCredits = () =>
              run(() => db.transaction((tx) => verifiedCommercialCreditsTx(tx, remaining.identity)));
            const verified = await readCredits();
            expect(verified).toHaveLength(2);
            expect(new Set(verified)).toEqual(new Set([firstCredit, secondCredit]));
            const assignCreditEvidence = (correctionId: number, voucherId: number) =>
              w.q(
                "UPDATE retail_stock_operations SET metadata=jsonb_set(metadata,'{factoryVoucherIds}',jsonb_build_array($3::int)) WHERE company_id=$1 AND id=$2 AND operation_type='sack_trip_correction'",
                [retail, correctionId, voucherId]
              );
            await assignCreditEvidence(correction.correctionId, secondCredit);
            await expect(readCredits()).resolves.toEqual([secondCredit]);
            await assignCreditEvidence(lastCorrection.correctionId, firstCredit);
            await expect(readCredits()).resolves.toEqual([]);
            return;
          }
          const revised = await financialPreview(w, orderId, trip.dispatchId);
          const repost = await finalizeTrip(w, orderId, trip.dispatchId, {
            confirm: true,
            sourceFingerprint: defined(revised.source, "revised.source").sourceFingerprint,
            chargeFingerprint: revised.chargeFingerprint,
          });
          expect(repost.status, JSON.stringify(repost.body)).toBe(200);
          expect(repost.body.revision).toBe(Number(trip.posting.revision) + 1);
          const found = await run(() =>
            findFactorySackCandidates(retail, {
              factoryCompanyId: w.companyId,
              reference: bales[0].reference,
            })
          );
          expect(found).toMatchObject([
            {
              revision: repost.body.revision,
              payableCost: "100.00",
              baleId: bales[0].baleId,
            },
          ]);
          const replacement = await receive(
            0,
            Number(repost.body.revision),
            defined(revised.source, "revised.source").sourceFingerprint
          );
          expect(await liability()).toBe(100);
          const secondReview = await run(() => previewFactorySackTripCorrection(retail, replacement));
          expect(secondReview.blockers).toEqual([]);
          await run(() =>
            reverseFactorySackTrip(retail, replacement, {
              ...input,
              requestKey: randomUUID(),
              reviewFingerprint: secondReview.reviewFingerprint,
            })
          );
          expect(await liability()).toBe(0);
        } finally {
          vi.unstubAllEnvs();
        }
      })
  );
});
