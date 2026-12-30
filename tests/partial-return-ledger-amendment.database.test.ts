import { readLinkedContainerReportRows } from "../server/services/stats/readLinkedContainerReportRows";
import { loadSupplierPurchaseOrdersPage } from "../server/services/vouchers/loadSupplierPurchaseOrdersPage";
import { loadPurchaseViewEntries } from "../server/services/global-transaction/globalTransactionDetailQueries";
import { inventoryNegativeLayers, purchaseOrders } from "@shared/schema";
import { expect, it, vi } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import { rolledBackApp } from "./helpers/rolledBackFactoryApp";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { appendLinkedTradeArticle } from "../server/services/intercompany/appendLinkedTradeArticle";
import { runLinkedReceiptCorrection } from "../server/services/intercompany/runLinkedReceiptCorrection";
import { receiveLinkedTrade } from "../server/services/intercompany/receipt";
import { returnLinkedReceiptPart } from "../server/services/intercompany/linkedReceiptPartialReturn";
import { previewPartialReturnReceiptAmendment } from "../server/services/intercompany/previewPartialReturnReceiptAmendment";
import { db } from "../server/db";
import { adjustInventory } from "../server/inventoryHelper";
import { postStockMovementTx } from "../server/services/inventory/stockMovementIntegrityService";
import { createDatabaseStockMovementAdapter } from "../server/services/inventory/databaseStockMovementAdapter";
import { postErpVoucherTx } from "../server/services/accounting/erp-voucher-posting/erpVoucherPosting";
import { salesItems } from "@shared/schema";
import { readLinkedOffloadDetail } from "../server/services/intercompany/linked-offload-read-model/linkedOffloadReadModel";
import { readPostedStockMovements } from "../server/services/inventory-movement/readPostedStockMovements";
import { linkedOffloadDaybookCte } from "../server/routes/voucher/linkedOffloadDaybookSql";
import { revisedImportedPurchaseAmountSql } from "../server/services/intercompany/importedPurchaseDaybook";
import { eq } from "drizzle-orm";
import { vouchers } from "@shared/schema";
import { applyPartialReturnReceiptAmendment } from "../server/services/intercompany/applyPartialReturnReceiptAmendment";
import { withTradeScope } from "../server/services/intercompany/tradeSyncLoadTradeTx";
import { buildPartialReturnLedgerTransitionsTx } from "../server/services/intercompany/partialReturnLedgerTransitions";
import { planPartialReturnLedgerAmendment } from "../server/services/intercompany/partialReturnLedgerAmendmentPlan";
import { checkPartialReturnAmendmentReadinessTx } from "../server/services/intercompany/partialReturnAmendmentPreflight";

/**
 * Migration 0131 names one approved container. Inside this rolled-back
 * transaction the same rule names the fixture's container; every other
 * condition of the live rule stays as it is.
 */
async function approveFixtureContainer(
  w: Awaited<ReturnType<typeof createIntercompanyTradeWorld>>,
  containerId: number
) {
  const approved = "c.company_id=13 AND c.container_number='INV-012014'";
  const [{ rule }] = await w.q<{ rule: string }>(
    "SELECT pg_get_functiondef('public.ic_receipt_amendment_transition_allowed(text,jsonb,jsonb)'::regprocedure) AS rule"
  );
  expect(rule.split(approved)).toHaveLength(2);
  await w.q("SELECT set_config('app.test_approved_container',$1,true)", [String(containerId)]);
  await w.q(rule.replace(approved, "c.id::text=current_setting('app.test_approved_container')"));
}

it(
  "qualifies exact original purchase pairs, real four-journal technical clearing and five-bale return",
  () =>
    withRolledBackPool(async (client) => {
      const day = "2026-12-10";
      const w = await createIntercompanyTradeWorld(client, {
        landed: "200.00",
        quantity: 8,
        separateSourceStock: true,
        originalPurchaseDate: day,
      });
      const t = await w.trade();
      await t.audit({ technicalProfitNetting: true });
      const actor = w.identity(w.destinationCompanyId);
      const addItem = (companyId: number) =>
        w.one("INSERT INTO stock_items(company_id,code,name,uom) VALUES($1,$2,'Second article','BL') RETURNING id", [
          companyId,
          "ADD-" + w.tag,
        ]);
      await addItem(w.sourceCompanyId);
      const second = await addItem(w.destinationCompanyId);
      const locationId = await w.one("INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Depot') RETURNING id", [
        w.destinationCompanyId,
        w.tag,
      ]);
      const inventoryAccountId = await w.one(
        "INSERT INTO ledger_accounts(company_id,code,name,account_type) VALUES($1,'INVENTORY','Inventory','Asset') RETURNING id",
        [w.destinationCompanyId]
      );
      const companyId = w.destinationCompanyId,
        stockItemId = w.stockItemId;
      const scoped = <T>(work: () => Promise<T>) => withTradeScope(actor, [w.sourceCompanyId, companyId], work);
      await scoped(() =>
        db.transaction(async (tx) => {
          await adjustInventory(tx, locationId, stockItemId, 1, companyId, undefined, "Opening stock", undefined, {
            incomingValue: "50.00",
          });
          await postStockMovementTx(
            tx,
            {
              companyId,
              stockItemId,
              kind: "receipt",
              quantity: "1",
              unitCost: "50",
              toLocationId: locationId,
              occurredAt: "2026-12-09T12:00:00Z",
              source: { sourceType: "opening-stock", sourceId: w.tag, idempotencyKey: "opening-" + w.tag },
            },
            createDatabaseStockMovementAdapter()
          );
        })
      );
      const firstReceipt = await receiveLinkedTrade(
        {
          tradeId: t.tradeId,
          expectedVersion: 1,
          requestKey: "first-receipt-" + w.tag,
          postingDate: day,
          locationId,
          inventoryAccountId,
          allowStockVariance: true,
          arrivalEvidence: "Verified first arrival",
          reason: "Receive original supplier invoice",
          confirmPhysicalArrival: true,
          confirmNoAdditionalUnpostedCharges: true,
        },
        actor
      );
      await runLinkedReceiptCorrection(
        {
          receiptId: firstReceipt.receiptId,
          requestKey: "first-reverse-" + w.tag,
          currentDay: day,
          action: "reverse",
          expectedVersion: 1,
          expectedPostingDate: day,
          confirmedErroneousCharges: true,
          reason: "Reverse original receipt for corrected supplier invoice",
        },
        actor
      );
      const firstReceiptAudit = await w.q("SELECT * FROM intercompany_destination_receipt_items WHERE receipt_id=$1", [
        firstReceipt.receiptId,
      ]);
      const addition = await appendLinkedTradeArticle(
        {
          tradeId: t.tradeId,
          expectedVersion: 1,
          requestKey: "addition-" + w.tag,
          postingDate: day,
          reason: "Corrected original supplier invoice",
          addition: {
            stockItemId: second,
            quantity: "1",
            rate: "55",
            documentCharges: "5.40",
            documentReference: "INV-corrected",
            confirmedSupplierCorrection: true,
          },
          lines: [{ lineLinkId: t.lineLinkId, itemName: "Bales", quantity: "8", rate: "25" }],
        },
        actor
      );
      expect(addition.landedCost).toBe("260.40");
      const [{ posted_voucher_ids: priorIds }] = await w.q<{ posted_voucher_ids: number[] }>(
        "SELECT posted_voucher_ids FROM intercompany_trade_revisions WHERE id=$1",
        [addition.revisionId]
      );
      expect(priorIds).toHaveLength(4);
      const receipt = await receiveLinkedTrade(
        {
          tradeId: t.tradeId,
          expectedVersion: addition.version,
          requestKey: "receipt-" + w.tag,
          postingDate: day,
          locationId,
          inventoryAccountId,
          allowStockVariance: true,
          arrivalEvidence: "Verified arrival",
          reason: "Receive corrected supplier invoice",
          confirmPhysicalArrival: true,
          confirmNoAdditionalUnpostedCharges: true,
        },
        actor
      );
      const cash = await w.ledger(companyId, "CASH", "Asset"),
        revenue = await w.ledger(companyId, "REVENUE", "Income");
      const saleId = await scoped(() =>
        db.transaction(async (tx) => {
          const posted = await postErpVoucherTx(tx, {
            companyId,
            voucherType: "Sales",
            voucherDate: day,
            locationId,
            currency: "USD",
            description: "Periodic POS sale",
            sourceModule: "pos",
            source: { type: "pos-sale", id: w.tag },
            lines: [
              { ledgerAccountId: cash, debit: "60.00" },
              { ledgerAccountId: revenue, credit: "60.00" },
            ],
            actor: { userId: w.userId },
          });
          const moved = await adjustInventory(
            tx,
            locationId,
            stockItemId,
            -1,
            companyId,
            undefined,
            "POS Sale",
            posted.voucher.id
          );
          expect(Number(moved.valueDelta)).toBe(-28.31);
          await tx.insert(salesItems).values({
            voucherId: posted.voucher.id,
            stockItemId,
            quantity: "1",
            sellingPrice: "60",
            costPrice: "28.31",
            totalSales: "60",
            totalCost: "28.31",
            valueMoved: "28.31",
            profit: "31.69",
          });
          await postStockMovementTx(
            tx,
            {
              companyId,
              stockItemId,
              kind: "issue",
              quantity: "1",
              unitCost: "28.31",
              fromLocationId: locationId,
              occurredAt: day + "T14:00:00Z",
              source: { sourceType: "pos-sale", sourceId: String(posted.voucher.id), idempotencyKey: "sale-" + w.tag },
            },
            createDatabaseStockMovementAdapter()
          );
          return posted.voucher.id;
        })
      );
      const positions = await w.q<{ id: number; stock_item_id: number }>(
        "SELECT id,stock_item_id FROM intercompany_destination_receipt_items WHERE receipt_id=$1",
        [receipt.receiptId]
      );
      const rows = positions.map((row) => ({
        receiptItemId: Number(row.id),
        quantity: row.stock_item_id === second ? "1" : "4",
        reference: row.stock_item_id === second ? "REF105" : "REF101, REF102, REF103, REF104",
      }));
      const returned = await returnLinkedReceiptPart(
        {
          tradeId: t.tradeId,
          expectedVersion: addition.version,
          requestKey: "return-" + w.tag,
          postingDate: "2026-12-11",
          reason: "Return five bales",
          partialReturn: {
            receiptId: receipt.receiptId,
            documentCharges: "2.40",
            documentReference: "RETURN-5",
            confirmed: true,
            rows,
          },
        },
        actor
      );
      await client.query("SET CONSTRAINTS ic_partial_return_commit IMMEDIATE");
      const partialDetail = await scoped(() => readLinkedOffloadDetail(receipt.receiptId, companyId));
      expect(partialDetail).toMatchObject({ totalBales: "9", netTotalBales: "4", liveLandedValue: "102.40" });
      expect(partialDetail?.items).toHaveLength(2);
      expect(partialDetail?.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: expect.any(Number),
            stockItemId,
            quantity: "8.000",
            returnedQty: "4.000",
            netQty: "4.000",
          }),
          expect.objectContaining({
            id: expect.any(Number),
            stockItemId: second,
            quantity: "1.000",
            returnedQty: "1.000",
            netQty: "0.000",
          }),
        ])
      );
      const report = await previewPartialReturnReceiptAmendment(
        { tradeId: t.tradeId, expectedVersion: returned.version, receiptId: receipt.receiptId },
        actor
      );
      // The configured receipt preflight must exercise the actual ledger/stock guards,
      // not just the replay arithmetic. It must remain available with apply disabled.
      vi.stubEnv("ERP_LINKED_RETURN_REPLAY_APPLY_ENABLED", "0");
      vi.stubEnv("ERP_LINKED_RETURN_REPLAY_APPLY_TRADE_ID", String(t.tradeId));
      vi.stubEnv("ERP_LINKED_RETURN_REPLAY_APPLY_RECEIPT_ID", String(receipt.receiptId));
      try {
        const configuredInput = { tradeId: t.tradeId, receiptId: receipt.receiptId, expectedVersion: returned.version };
        const ready = await previewPartialReturnReceiptAmendment(configuredInput, actor);
        expect(ready).toMatchObject({ amendmentPreflight: { ok: true } });
        expect(ready.reviewFingerprint).toBe(report.reviewFingerprint);
        const perpetual = await scoped(() =>
          db.transaction((tx) =>
            checkPartialReturnAmendmentReadinessTx(tx, { ...report, accountingMode: "perpetual" }, w.userId)
          )
        );
        expect(perpetual).toEqual({
          ok: false,
          stage: "stock-readiness",
          code: "AMENDMENT_PERPETUAL_MODE_UNSUPPORTED",
        });
        const [{ id: layer }] = await scoped(() =>
          db
            .insert(inventoryNegativeLayers)
            .values({ companyId, locationId, stockItemId, qty: "1", provisionalRate: "1" })
            .returning({ id: inventoryNegativeLayers.id })
        );
        try {
          const blocked = await previewPartialReturnReceiptAmendment(configuredInput, actor);
          expect(blocked).toMatchObject({
            amendmentPreflight: {
              ok: false,
              stage: "stock-readiness",
              code: "AMENDMENT_NEGATIVE_LAYER_REPLAY_REQUIRED",
            },
          });
          expect(blocked.reviewFingerprint).toBe(report.reviewFingerprint);
          expect(
            await scoped(() =>
              db
                .select({ id: inventoryNegativeLayers.id })
                .from(inventoryNegativeLayers)
                .where(eq(inventoryNegativeLayers.id, layer))
            )
          ).toEqual([{ id: layer }]);
        } finally {
          await scoped(() => db.delete(inventoryNegativeLayers).where(eq(inventoryNegativeLayers.id, layer)));
        }
      } finally {
        vi.unstubAllEnvs();
      }
      expect(report).not.toHaveProperty("amendmentPreflight");
      const result = planPartialReturnLedgerAmendment(report);
      expect(result).toMatchObject({
        postingDate: day,
        netSourcePayable: "102.40",
        netDestinationPayable: "102.40",
        supersedeVoucherIds: [...priorIds, ...returned.voucherIds],
        originalVouchers: [
          { voucherId: t.vouchers.sourcePurchase, targetAmount: "102.40" },
          { voucherId: t.vouchers.destinationPurchase, targetAmount: "102.40" },
          { voucherId: report.financial.originalIds[0], targetAmount: "102.40" },
        ],
        unchangedCash: true,
        applyAvailable: false,
      });
      const transitions = await withTradeScope(actor, [w.sourceCompanyId, w.destinationCompanyId], () =>
        db.transaction((tx) =>
          buildPartialReturnLedgerTransitionsTx(tx, report, w.userId, new Date("2026-12-12T12:00:00Z"))
        )
      );
      expect(transitions).toHaveLength(9);
      const retained = transitions.filter((row) => !row.after.deletedAt);
      expect(retained).toHaveLength(3);
      expect(
        retained.every(
          (row) =>
            row.after.totalAmount === "102.40" &&
            row.after.voucherDate === day &&
            row.before.voucherNumber === row.after.voucherNumber
        )
      ).toBe(true);
      for (const row of retained) {
        expect(row.entries).toHaveLength(2);
        expect(row.entries.map((entry) => Number(entry.after.debitAmount) + Number(entry.after.creditAmount))).toEqual([
          102.4, 102.4,
        ]);
      }
      for (const row of transitions.filter((row) => row.after.deletedAt)) {
        expect(row.after.originalVoucherNumber).toBe(row.before.voucherNumber);
        expect(row.after.voucherNumber).toContain("~DEL");
        expect(row.entries.every((entry) => entry.after === entry.before)).toBe(true);
      }
      const saleLedger = await w.q("SELECT * FROM voucher_entries WHERE voucher_id=$1 ORDER BY id", [saleId]);
      const saleVoucher = await w.q("SELECT * FROM vouchers WHERE id=$1", [saleId]);
      const count = await w.q("SELECT count(*)::int AS n FROM vouchers WHERE company_id=ANY($1::int[])", [
        [companyId, w.sourceCompanyId],
      ]);
      const input = {
        tradeId: t.tradeId,
        expectedVersion: returned.version,
        receiptId: receipt.receiptId,
        reviewFingerprint: report.reviewFingerprint,
        reason: "Approved original dated receipt amendment",
        confirmed: true as const,
      };
      await expect(
        applyPartialReturnReceiptAmendment({ ...input, reviewFingerprint: "0".repeat(64) }, actor)
      ).rejects.toThrow(/changed/);
      // A committed partial return cannot authorize ordinary manual editing.
      await expect(
        scoped(() =>
          db.transaction((tx) =>
            tx.update(vouchers).set({ totalAmount: "1.00" }).where(eq(vouchers.id, t.vouchers.sourcePurchase))
          )
        )
      ).rejects.toThrow();
      const snapshot = async () => ({
        vouchers: await w.q("SELECT * FROM vouchers WHERE company_id=ANY($1::int[]) ORDER BY id", [
          [companyId, w.sourceCompanyId],
        ]),
        entries: await w.q("SELECT * FROM voucher_entries WHERE company_id=ANY($1::int[]) ORDER BY id", [
          [companyId, w.sourceCompanyId],
        ]),
        stock: await w.q("SELECT * FROM inventory WHERE location_id=$1 ORDER BY id", [locationId]),
        sale: await w.q("SELECT * FROM sales_items WHERE voucher_id=$1", [saleId]),
      });
      const baseline = await snapshot();
      // The database rule allows this correction for one approved container only (migration 0131).
      const applyInOwnTransaction = () =>
        scoped(() => db.transaction(() => applyPartialReturnReceiptAmendment(input, actor)));
      await expect(applyInOwnTransaction()).rejects.toMatchObject({
        cause: { message: "Amended historical journal and its entries are immutable" },
      });
      expect(await snapshot()).toEqual(baseline);
      await approveFixtureContainer(w, t.containerId);
      await expect(
        scoped(() =>
          db.transaction(async () => {
            await applyPartialReturnReceiptAmendment(input, actor);
            throw Error("force rollback after full atomic apply");
          })
        )
      ).rejects.toThrow("force rollback after full atomic apply");
      expect(await snapshot()).toEqual(baseline);
      expect(
        await w.q("SELECT id FROM intercompany_audit_events WHERE event_key=$1", [
          "ic-receipt-amendment:" + returned.revisionId,
        ])
      ).toEqual([]);
      const denied = await w.one(
        "INSERT INTO role_feature_permissions(company_id,role,feature_key,enabled) VALUES($1,'Owner','act_adjust_stock',false) RETURNING id",
        [w.sourceCompanyId]
      );
      await expect(applyPartialReturnReceiptAmendment(input, actor)).rejects.toMatchObject({ status: 403 });
      await w.q("DELETE FROM role_feature_permissions WHERE id=$1", [denied]);
      const oneCompany = await w.otherUser([[companyId, "Owner"]]);
      await expect(
        applyPartialReturnReceiptAmendment(input, w.identity(companyId, "Owner", oneCompany))
      ).rejects.toMatchObject({ status: 403 });
      const password = "isolated-receipt-amendment";
      const [{ username }] = await w.q<{ username: string }>(
        "UPDATE users SET password=$1 WHERE id=$2 RETURNING username",
        [await bcrypt.hash(password, 4), w.userId]
      );
      const browser = request.agent(await rolledBackApp());
      expect(
        (await browser.post("/api/auth/login").set("X-Forwarded-For", "10.77.29.101").send({ username, password }))
          .status
      ).toBe(200);
      expect((await browser.post("/api/auth/set-company").send({ companyId })).status).toBe(200);
      const endpoint = `/api/intercompany-container-trading/linked-trades/${t.tradeId}/partial-return-replay-apply`;
      const { tradeId: unusedTradeId, ...body } = input;
      expect(unusedTradeId).toBe(t.tradeId);
      let apply;
      try {
        vi.stubEnv("ERP_LINKED_RETURN_REPLAY_APPLY_ENABLED", "0");
        expect((await browser.post(endpoint).send(body)).status).toBe(404);
        vi.stubEnv("ERP_LINKED_RETURN_REPLAY_PREVIEW_ENABLED", "1");
        vi.stubEnv("ERP_LINKED_RETURN_REPLAY_APPLY_TRADE_ID", String(t.tradeId));
        vi.stubEnv("ERP_LINKED_RETURN_REPLAY_APPLY_RECEIPT_ID", String(receipt.receiptId));
        const previewUrl = endpoint.replace("-apply", "-preview");
        const query = { receiptId: receipt.receiptId, expectedVersion: returned.version };
        const readyPreview = await browser.get(previewUrl).query(query);
        expect(readyPreview.status).toBe(200);
        expect(readyPreview.body).toMatchObject({
          amendmentPreflight: { ok: true },
          amendmentReview: { retireCount: 6 },
        });
        const [{ id: layerId }] = await scoped(() =>
          db
            .insert(inventoryNegativeLayers)
            .values({ companyId, locationId, stockItemId, qty: "1", provisionalRate: "1" })
            .returning({ id: inventoryNegativeLayers.id })
        );
        try {
          const blockedPreview = await browser.get(previewUrl).query(query);
          expect(blockedPreview.status).toBe(200);
          expect(blockedPreview.body).toMatchObject({
            amendmentPreflight: {
              ok: false,
              stage: "stock-readiness",
              code: "AMENDMENT_NEGATIVE_LAYER_REPLAY_REQUIRED",
            },
            amendmentReview: null,
          });
        } finally {
          await scoped(() => db.delete(inventoryNegativeLayers).where(eq(inventoryNegativeLayers.id, layerId)));
        }

        vi.stubEnv("ERP_LINKED_RETURN_REPLAY_APPLY_ENABLED", "1");
        vi.stubEnv("ERP_LINKED_RETURN_REPLAY_APPLY_TRADE_ID", String(t.tradeId));
        vi.stubEnv("ERP_LINKED_RETURN_REPLAY_APPLY_RECEIPT_ID", String(receipt.receiptId + 1));
        expect((await browser.post(endpoint).send(body)).status).toBe(404);
        vi.stubEnv("ERP_LINKED_RETURN_REPLAY_APPLY_RECEIPT_ID", String(receipt.receiptId));
        expect((await browser.post(endpoint).send({ ...body, confirmed: false })).status).toBeGreaterThanOrEqual(400);
        const response = await browser.post(endpoint).send(body);
        expect(response.status, response.text).toBe(200);
        apply = response.body;
      } finally {
        vi.unstubAllEnvs();
      }

      expect(apply.originalVouchers).toEqual(
        expect.arrayContaining([
          t.vouchers.sourcePurchase,
          t.vouchers.destinationPurchase,
          report.financial.originalIds[0],
        ])
      );
      expect(apply.supersededVouchers).toEqual(expect.arrayContaining([...priorIds, ...returned.voucherIds]));
      expect(
        await w.q("SELECT count(*)::int AS n FROM vouchers WHERE company_id=ANY($1::int[])", [
          [companyId, w.sourceCompanyId],
        ])
      ).toEqual(count);
      expect(await w.q("SELECT * FROM voucher_entries WHERE voucher_id=$1 ORDER BY id", [saleId])).toEqual(saleLedger);
      expect(await w.q("SELECT * FROM vouchers WHERE id=$1", [saleId])).toEqual(saleVoucher);
      expect(
        (await w.q("SELECT total_cost,profit,total_sales,quantity FROM sales_items WHERE voucher_id=$1", [saleId]))[0]
      ).toMatchObject({ total_cost: "30.48", profit: "29.52", total_sales: "60.00", quantity: "1.000" });
      expect(
        (
          await w.q("SELECT quantity,total_value FROM inventory WHERE location_id=$1 AND stock_item_id=$2", [
            locationId,
            stockItemId,
          ])
        )[0]
      ).toMatchObject({ quantity: "4.000", total_value: "121.92" });
      await expect(applyPartialReturnReceiptAmendment(input, actor)).rejects.toThrow();
      await expect(
        scoped(() =>
          db.transaction((tx) =>
            tx.update(vouchers).set({ deletedAt: null }).where(eq(vouchers.id, returned.voucherIds[0]))
          )
        )
      ).rejects.toThrow();
      expect(
        await w.q("SELECT * FROM intercompany_destination_receipt_items WHERE receipt_id=$1", [firstReceipt.receiptId])
      ).toEqual(firstReceiptAudit);
      const detail = await scoped(() => readLinkedOffloadDetail(receipt.receiptId, companyId));
      expect(detail).toMatchObject({
        totalBales: "4",
        liveLandedValue: "102.40",
        containerChargesTotal: "2.40",
        linkedReceiptHistoricalAmendment: true,
      });
      expect(detail?.items).toHaveLength(1);
      expect(detail?.items[0]).toMatchObject({
        id: expect.any(Number),
        stockItemId,
        quantity: "4.000",
        totalValue: "102.40",
      });
      expect(detail).not.toHaveProperty("netTotalBales");
      expect(detail?.items[0]).not.toHaveProperty("returnedQty");
      const movements = await scoped(() =>
        readPostedStockMovements({
          companyId,
          stockItemId,
          locationId,
          fromDate: day,
          toDate: "2026-12-11",
          toDateExclusive: false,
        })
      );
      expect(movements).toHaveLength(2);
      expect(movements[0]).toMatchObject({ date: day, vchType: "Container Offload", inwardQty: 4, inwardValue: 102.4 });
      expect(movements[1]).toMatchObject({ date: day, outwardQty: 1, outwardValue: 30.48 });
      const removed = await scoped(() =>
        readPostedStockMovements({
          companyId,
          stockItemId: second,
          locationId,
          fromDate: day,
          toDate: "2026-12-11",
          toDateExclusive: false,
        })
      );
      expect(removed).toEqual([]);
      const daybook = await w.q<{ payload: { itemsTotal: number; totalBales: number } }>(
        "WITH " + linkedOffloadDaybookCte + " SELECT payload FROM linked_offload_rows",
        [companyId, day, day]
      );
      expect(daybook).toHaveLength(1);
      expect(daybook[0].payload).toMatchObject({ itemsTotal: 102.4, totalBales: 4 });
      const purchase = await w.q<{ amount: string }>(
        "SELECT COALESCE((" +
          revisedImportedPurchaseAmountSql +
          "),v.total_amount)::text AS amount FROM vouchers v WHERE id=$1",
        [t.vouchers.destinationPurchase]
      );
      expect(purchase).toEqual([{ amount: "102.40" }]);
      const poIds = [t.sourcePoId, t.destinationPoId];
      expect(
        await w.q("SELECT items_total,document_charges FROM purchase_orders WHERE id=ANY($1::int[]) ORDER BY id", [
          poIds,
        ])
      ).toEqual([
        { items_total: "255.00", document_charges: "5.40" },
        { items_total: "255.00", document_charges: "5.40" },
      ]);
      expect(
        await w.q(
          "SELECT items_total,document_charges FROM ic_effective_purchase_orders WHERE id=ANY($1::int[]) ORDER BY id",
          [poIds]
        )
      ).toEqual([
        { items_total: "100.00", document_charges: "2.40" },
        { items_total: "100.00", document_charges: "2.40" },
      ]);
      expect(
        await w.q(
          "SELECT item_name,quantity,line_total FROM ic_effective_po_line_items WHERE po_id=ANY($1::int[]) ORDER BY po_id",
          [poIds]
        )
      ).toEqual([
        { item_name: "Bales", quantity: "4.000", line_total: "100.00" },
        { item_name: "Bales", quantity: "4.000", line_total: "100.00" },
      ]);
      expect(
        await w.q("SELECT items_total,charges_total,grand_total FROM ic_effective_containers WHERE id=$1", [
          t.containerId,
        ])
      ).toEqual([{ items_total: "100.00", charges_total: "2.40", grand_total: "102.40" }]);
      const reportRows = await scoped(() => readLinkedContainerReportRows([companyId], {}));
      expect(reportRows.find((row) => row.id === t.containerId)).toMatchObject({
        itemsTotal: "100.00",
        chargesTotal: "2.40",
        grandTotal: "102.40",
      });
      const supplier = await scoped(() =>
        loadSupplierPurchaseOrdersPage({
          condition: eq(purchaseOrders.id, t.destinationPoId),
          structured: false,
          limit: 20,
          offset: 0,
          companyIds: [companyId, w.sourceCompanyId],
        })
      );
      expect(supplier.attributedRows[0]).toMatchObject({ itemsTotal: "100.00", documentCharges: "2.40" });
      const view = await scoped(() => loadPurchaseViewEntries(t.vouchers.destinationPurchase, []));
      expect(view?.purchaseOrder).toMatchObject({ itemsTotal: "100.00", documentCharges: "2.40" });
      expect(view?.items).toHaveLength(1);
      expect(view?.items[0]).toMatchObject({ stockItemId, quantity: "4.000", totalAmount: "100.00" });
      expect(
        (
          await w.q<{ id: number }>(
            "SELECT id FROM ic_receipt_amendment_retired_vouchers WHERE id=ANY($1::int[]) ORDER BY id",
            [apply.supersededVouchers]
          )
        ).map((row) => row.id)
      ).toEqual([...apply.supersededVouchers].sort((a, b) => a - b));
    }),
  120000
);
